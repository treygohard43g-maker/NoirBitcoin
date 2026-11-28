import { auth } from "./firebase.js";

import {
    getFirestore,
    collection,
    query,
    where,
    onSnapshot,
    addDoc,
    serverTimestamp,
    doc,
    updateDoc,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const db = getFirestore(auth.app);

// ========================================
// CLOUDINARY
// ========================================

const CLOUDINARY_CLOUD_NAME = "ca44wizk";
const CLOUDINARY_UPLOAD_PRESET = "noirbitcoin_support";

const ADMIN_UID = "5jLniALGV6NvdsLSK43wON8upVj1";

// ========================================
// SUPPORT ELEMENTS
// ========================================

const customerList = document.getElementById("customerList");
const customerCount = document.getElementById("customerCount");
const adminMessages = document.getElementById("adminMessages");
const conversationHeader = document.getElementById("conversationHeader");
const adminReplyInput = document.getElementById("adminReplyInput");
const adminSendBtn = document.getElementById("adminSendBtn");
const adminImageInput = document.getElementById("adminImageInput");
const adminImageName = document.getElementById("adminImageName");
const adminLogoutBtn = document.getElementById("adminLogoutBtn");

let selectedAdminPhoto = null;

// ========================================
// WITHDRAWAL VERIFICATION ELEMENTS
// ========================================

const withdrawalVerificationPanel =
    document.getElementById("withdrawalVerificationPanel");

const verificationAmount =
    document.getElementById("verificationAmount");

const verificationWallet =
    document.getElementById("verificationWallet");

const verificationTime =
    document.getElementById("verificationTime");

const verificationStatus =
    document.getElementById("verificationStatus");

const confirmPaymentBtn =
    document.getElementById("confirmPaymentBtn");

const rejectPaymentBtn =
    document.getElementById("rejectPaymentBtn");

// ========================================
// STATE
// ========================================

let selectedUserId = null;
let selectedWithdrawalId = null;
let unsubscribeConversation = null;
let unsubscribeWithdrawal = null;

// ========================================
// TIME HELPER
// ========================================

function getTimestampMillis(timestamp) {
    if (!timestamp) return 0;

    if (typeof timestamp.toMillis === "function") {
        return timestamp.toMillis();
    }

    if (typeof timestamp.toDate === "function") {
        return timestamp.toDate().getTime();
    }

    const date = new Date(timestamp);

    return Number.isNaN(date.getTime())
        ? 0
        : date.getTime();
}

// ========================================
// ADMIN PHOTO SELECTION
// ========================================

if (adminImageInput) {
    adminImageInput.addEventListener("change", () => {
        const file = adminImageInput.files[0];

        if (!file) return;

        if (!file.type.startsWith("image/")) {
            alert("Please select an image.");
            adminImageInput.value = "";
            return;
        }

        if (file.size > 10 * 1024 * 1024) {
            alert("This photo is larger than 10 MB.");
            adminImageInput.value = "";
            return;
        }

        selectedAdminPhoto = file;

        if (adminImageName) {
            adminImageName.textContent = file.name;
        }
    });
}

// ========================================
// ADMIN AUTH
// ========================================

auth.onAuthStateChanged((user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    if (user.uid !== ADMIN_UID) {
        alert("Access denied.");
        window.location.href = "dashboard.html";
        return;
    }

    loadCustomers();
});

// ========================================
// LOAD CUSTOMERS
// ========================================

function loadCustomers() {
    let supportCustomers = [];
    let withdrawalCustomers = [];

    const supportQuery = query(
        collection(db, "supportMessages")
    );

    onSnapshot(
        supportQuery,
        (snapshot) => {
            supportCustomers = [];

            snapshot.forEach((messageDoc) => {
                const message = messageDoc.data();

                if (!message.userId) return;

                supportCustomers.push({
                    id: messageDoc.id,
                    ...message
                });
            });

            mergeCustomers();
        },
        (error) => {
            console.error("Support customer error:", error);
        }
    );

    const withdrawalQuery = query(
        collection(db, "withdrawalVerifications")
    );

    onSnapshot(
        withdrawalQuery,
        (snapshot) => {
            withdrawalCustomers = [];

            snapshot.forEach((withdrawalDoc) => {
                const withdrawal = withdrawalDoc.data();

                if (!withdrawal.userId) return;

                withdrawalCustomers.push({
                    id: withdrawalDoc.id,
                    ...withdrawal
                });
            });

            mergeCustomers();
        },
        (error) => {
            console.error("Withdrawal customer error:", error);
        }
    );

    function mergeCustomers() {
        const customers = new Map();

        const sortedMessages = [...supportCustomers].sort(
            (a, b) =>
                getTimestampMillis(b.timestamp) -
                getTimestampMillis(a.timestamp)
        );

        sortedMessages.forEach((message) => {
            if (customers.has(message.userId)) return;

            customers.set(message.userId, {
                userId: message.userId,
                userName: message.userName || "Customer",
                userEmail: message.userEmail || "No email available",
                lastMessage:
                    message.message ||
                    (message.imageUrl ? "📷 Photo" : "No message"),
                imageUrl: message.imageUrl || "",
                sender: message.sender || "user",
                timestamp: message.timestamp
            });
        });

        withdrawalCustomers.forEach((withdrawal) => {
            const existingCustomer = customers.get(withdrawal.userId);

            if (existingCustomer) {
                if (withdrawal.status === "pending") {
                    existingCustomer.lastMessage =
                        "💳 Payment verification submitted";

                    existingCustomer.sender = "user";
                    existingCustomer.timestamp = withdrawal.createdAt;
                }

                return;
            }

            customers.set(withdrawal.userId, {
                userId: withdrawal.userId,
                userName: withdrawal.userName || "Customer",
                userEmail: withdrawal.userEmail || "No email available",
                lastMessage:
                    withdrawal.status === "pending"
                        ? "💳 Payment verification submitted"
                        : "Withdrawal verification",
                imageUrl: "",
                sender: "user",
                timestamp: withdrawal.createdAt
            });
        });

        renderCustomers(Array.from(customers.values()));
    }
}

// ========================================
// RENDER CUSTOMER LIST
// ========================================

function renderCustomers(customers) {
    customerCount.textContent = customers.length;

    if (customers.length === 0) {
        customerList.innerHTML = `
            <div class="empty-customers">
                <i class="fa-regular fa-comments"></i>
                <p>No support conversations yet.</p>
            </div>
        `;
        return;
    }

    customerList.innerHTML = "";

    customers.forEach((customer) => {
        const item = document.createElement("button");

        item.className = "customer-item";
        item.type = "button";

        if (selectedUserId === customer.userId) {
            item.classList.add("active");
        }

        const customerName = customer.userName || "Customer";
        const customerEmail = customer.userEmail || "No email available";
        const preview = customer.lastMessage || "No message";
        const messageTime = formatMessageTime(customer.timestamp);
        const isUnread = customer.sender === "user";

        item.innerHTML = `
            <div class="customer-avatar">
                <i class="fa-solid fa-user"></i>
            </div>

            <div class="customer-info">
                <div class="customer-top-row">
                    <strong>${escapeHTML(customerName)}</strong>
                    <small class="customer-time">${messageTime}</small>
                </div>

                <small class="customer-email">
                    ${escapeHTML(customerEmail)}
                </small>

                <span class="customer-preview">
                    ${escapeHTML(preview)}
                </span>
            </div>

            ${
                isUnread
                    ? `<span class="unread-dot" aria-label="Unread message"></span>`
                    : ""
            }
        `;

        item.addEventListener("click", () => {
            selectCustomer(
                customer.userId,
                customerName,
                customerEmail
            );
        });

        customerList.appendChild(item);
    });
}

// ========================================
// SELECT CUSTOMER
// ========================================

function selectCustomer(userId, customerName, customerEmail) {
    selectedUserId = userId;

    conversationHeader.innerHTML = `
        <div>
            <h2>${escapeHTML(customerName)}</h2>
            <span>
                ${escapeHTML(customerEmail || "No email available")}
                · Live support conversation
            </span>
        </div>
    `;

    adminReplyInput.disabled = false;
    adminSendBtn.disabled = false;

    if (unsubscribeConversation) {
        unsubscribeConversation();
        unsubscribeConversation = null;
    }

    if (unsubscribeWithdrawal) {
        unsubscribeWithdrawal();
        unsubscribeWithdrawal = null;
    }

    const conversationQuery = query(
        collection(db, "supportMessages"),
        where("userId", "==", userId)
    );

    unsubscribeConversation = onSnapshot(
        conversationQuery,
        (snapshot) => {
            adminMessages.innerHTML = "";

            if (withdrawalVerificationPanel) {
                adminMessages.appendChild(withdrawalVerificationPanel);
                withdrawalVerificationPanel.style.display = "none";
            }

            const messages = [];

            snapshot.forEach((messageDoc) => {
                messages.push({
                    id: messageDoc.id,
                    ...messageDoc.data()
                });
            });

            messages.sort(
                (a, b) =>
                    getTimestampMillis(a.timestamp) -
                    getTimestampMillis(b.timestamp)
            );

            messages.forEach((message) => {
                const isSupport = message.sender === "support";

                if (message.message) {
                    addAdminMessage(
                        message.message,
                        isSupport,
                        message.id
                    );
                }

                if (message.imageUrl) {
                    addAdminPhoto(
                        message.imageUrl,
                        isSupport,
                        message.id,
                        !message.message
                    );
                }
            });
        },
        (error) => {
            console.error("Conversation loading error:", error);
            alert("Unable to load conversation. Please check the console.");
        }
    );

    loadWithdrawalVerification(userId);
}

// ========================================
// LOAD WITHDRAWAL VERIFICATION
// ========================================

function loadWithdrawalVerification(userId) {
    if (unsubscribeWithdrawal) {
        unsubscribeWithdrawal();
        unsubscribeWithdrawal = null;
    }

    selectedWithdrawalId = null;
    hideWithdrawalVerification();

    const withdrawalQuery = query(
        collection(db, "withdrawalVerifications"),
        where("userId", "==", userId)
    );

    unsubscribeWithdrawal = onSnapshot(
        withdrawalQuery,
        (snapshot) => {
            if (snapshot.empty) {
                hideWithdrawalVerification();
                return;
            }

            const requests = [];

            snapshot.forEach((withdrawalDoc) => {
                requests.push({
                    id: withdrawalDoc.id,
                    ...withdrawalDoc.data()
                });
            });

            const pendingRequests = requests.filter(
                (request) => (request.status || "pending") === "pending"
            );

            if (pendingRequests.length === 0) {
                hideWithdrawalVerification();
                return;
            }

            pendingRequests.sort(
                (a, b) =>
                    getTimestampMillis(b.createdAt) -
                    getTimestampMillis(a.createdAt)
            );

            const request = pendingRequests[0];

            if (!request) {
                hideWithdrawalVerification();
                return;
            }

            selectedWithdrawalId = request.id;

            if (withdrawalVerificationPanel) {
                withdrawalVerificationPanel.style.display = "block";
            }

            if (verificationAmount) {
                verificationAmount.textContent = request.amount
                    ? `$${Number(request.amount).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                    })}`
                    : "—";
            }

            if (verificationWallet) {
                verificationWallet.textContent = request.wallet || "—";
            }

            if (verificationTime) {
                verificationTime.textContent =
                    formatMessageTime(request.createdAt);
            }

            updateVerificationUI("pending");
        },
        (error) => {
            console.error("Withdrawal verification error:", error);
        }
    );
}

// ========================================
// HIDE VERIFICATION
// ========================================

function hideWithdrawalVerification() {
    selectedWithdrawalId = null;

    if (withdrawalVerificationPanel) {
        withdrawalVerificationPanel.style.display = "none";
    }
}

// ========================================
// VERIFICATION UI
// ========================================

function updateVerificationUI(status) {
    if (!verificationStatus) return;

    if (confirmPaymentBtn) {
        confirmPaymentBtn.style.display = "none";
    }

    if (rejectPaymentBtn) {
        rejectPaymentBtn.style.display = "none";
    }

    verificationStatus.className = "verification-status";

    if (status === "pending") {
        verificationStatus.textContent = "Pending";
        verificationStatus.classList.add("pending");

        if (confirmPaymentBtn) {
            confirmPaymentBtn.style.display = "inline-flex";
        }

        if (rejectPaymentBtn) {
            rejectPaymentBtn.style.display = "inline-flex";
        }

        return;
    }

    if (status === "confirmed") {
        verificationStatus.textContent = "Payment Confirmed";
        verificationStatus.classList.add("confirmed");
        return;
    }

    if (status === "rejected") {
        verificationStatus.textContent = "Payment Not Received";
        verificationStatus.classList.add("rejected");
    }
}

// ========================================
// MESSAGE ACTIONS
// ========================================

function addAdminMessageActions(content, messageId, canEdit) {
    const actions = document.createElement("div");

    actions.className = "admin-message-actions";

    if (canEdit) {
        const editBtn = document.createElement("button");

        editBtn.type = "button";
        editBtn.className = "admin-edit-message";
        editBtn.textContent = "Edit";

        editBtn.addEventListener("click", async () => {
            const currentText =
                content.querySelector(".admin-message-bubble")?.textContent || "";

            const newText = prompt("Edit your message:", currentText);

            if (newText === null) return;

            const updatedText = newText.trim();

            if (!updatedText) {
                alert("Message cannot be empty.");
                return;
            }

            try {
                await updateDoc(
                    doc(db, "supportMessages", messageId),
                    { message: updatedText }
                );
            } catch (error) {
                console.error("Unable to edit message:", error);
                alert("Unable to edit this message.");
            }
        });

        actions.appendChild(editBtn);
    }

    const deleteBtn = document.createElement("button");

    deleteBtn.type = "button";
    deleteBtn.className = "admin-delete-message";
    deleteBtn.textContent = "Delete";

    deleteBtn.addEventListener("click", async () => {
        const confirmed = confirm(
            "Are you sure you want to delete this support message?"
        );

        if (!confirmed) return;

        try {
            await deleteDoc(
                doc(db, "supportMessages", messageId)
            );
        } catch (error) {
            console.error("Unable to delete message:", error);
            alert("Unable to delete this message.");
        }
    });

    actions.appendChild(deleteBtn);
    content.appendChild(actions);
}

// ========================================
// ADD ADMIN MESSAGE
// ========================================

function addAdminMessage(text, isSupport, messageId) {
    const row = document.createElement("div");

    row.className = isSupport
        ? "admin-message-row support"
        : "admin-message-row customer";

    const content = document.createElement("div");
    content.className = "admin-message-content";

    const sender = document.createElement("div");
    sender.className = "admin-message-sender";

    sender.textContent = isSupport
        ? "NoirBitcoin Support"
        : "Customer";

    const bubble = document.createElement("div");
    bubble.className = "admin-message-bubble";
    bubble.textContent = text;

    content.appendChild(sender);
    content.appendChild(bubble);

    // Admin controls only their own messages.
    if (isSupport) {
        addAdminMessageActions(content, messageId, true);
    }

    row.appendChild(content);
    adminMessages.appendChild(row);
}

// ========================================
// ADD ADMIN PHOTO
// ========================================

function addAdminPhoto(
    imageUrl,
    isSupport,
    messageId,
    showActions = true
) {
    const row = document.createElement("div");

    row.className = isSupport
        ? "admin-message-row support"
        : "admin-message-row customer";

    const content = document.createElement("div");
    content.className = "admin-message-content";

    const sender = document.createElement("div");
    sender.className = "admin-message-sender";

    sender.textContent = isSupport
        ? "NoirBitcoin Support"
        : "Customer";

    const image = document.createElement("img");

    image.className = "admin-chat-image";
    image.src = imageUrl;
    image.alt = isSupport ? "Support photo" : "Customer photo";
    image.loading = "lazy";

    image.addEventListener("click", () => {
        openAdminImage(imageUrl);
    });

    content.appendChild(sender);
    content.appendChild(image);

    if (isSupport && showActions) {
        addAdminMessageActions(content, messageId, false);
    }

    row.appendChild(content);
    adminMessages.appendChild(row);
}

// ========================================
// OPEN ADMIN IMAGE
// ========================================

function openAdminImage(imageUrl) {
    const overlay = document.createElement("div");

    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.background = "rgba(0,0,0,0.9)";
    overlay.style.display = "flex";
    overlay.style.alignItems = "center";
    overlay.style.justifyContent = "center";
    overlay.style.zIndex = "99999";
    overlay.style.padding = "20px";

    const image = document.createElement("img");

    image.src = imageUrl;
    image.style.maxWidth = "100%";
    image.style.maxHeight = "100%";
    image.style.objectFit = "contain";

    overlay.appendChild(image);

    overlay.addEventListener("click", () => {
        overlay.remove();
    });

    document.body.appendChild(overlay);
}

// ========================================
// SEND ADMIN TEXT OR PHOTO
// ========================================

async function sendAdminReply() {
    const text = adminReplyInput.value.trim();

    if (!text && !selectedAdminPhoto) {
        return;
    }

    if (!selectedUserId) {
        alert("Please select a customer first.");
        return;
    }

    adminSendBtn.disabled = true;

    try {
        let photoURL = "";

        if (selectedAdminPhoto) {
            const formData = new FormData();

            formData.append("file", selectedAdminPhoto);
            formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

            const response = await fetch(
                `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
                {
                    method: "POST",
                    body: formData
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.error?.message || "Photo upload failed."
                );
            }

            photoURL = result.secure_url;
        }

        await addDoc(
            collection(db, "supportMessages"),
            {
                userId: selectedUserId,
                sender: "support",
                message: text,
                imageUrl: photoURL,
                timestamp: serverTimestamp()
            }
        );

        adminReplyInput.value = "";
        selectedAdminPhoto = null;

        if (adminImageInput) {
            adminImageInput.value = "";
        }

        if (adminImageName) {
            adminImageName.textContent = "";
        }

    } catch (error) {
        console.error("Unable to send admin message:", error);

        alert(
            "Unable to send message or photo. Please try again."
        );
    } finally {
        adminSendBtn.disabled = false;
    }
}

// ========================================
// SEND BUTTON
// ========================================

if (adminSendBtn) {
    adminSendBtn.addEventListener("click", sendAdminReply);
}

// ========================================
// ENTER TO SEND
// ========================================

if (adminReplyInput) {
    adminReplyInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            sendAdminReply();
        }
    });
}

// ========================================
// APPROVE PAYMENT
// ========================================

if (confirmPaymentBtn) {
    confirmPaymentBtn.addEventListener("click", async () => {
        if (!selectedWithdrawalId) {
            alert("No withdrawal verification request selected.");
            return;
        }

        confirmPaymentBtn.disabled = true;

        if (rejectPaymentBtn) {
            rejectPaymentBtn.disabled = true;
        }

        try {
            await updateDoc(
                doc(
                    db,
                    "withdrawalVerifications",
                    selectedWithdrawalId
                ),
                {
                    status: "confirmed",
                    confirmedAt: serverTimestamp(),
                    confirmedBy: ADMIN_UID
                }
            );
        } catch (error) {
            console.error("Unable to confirm payment:", error);
            alert("Unable to confirm payment.");
        } finally {
            confirmPaymentBtn.disabled = false;

            if (rejectPaymentBtn) {
                rejectPaymentBtn.disabled = false;
            }
        }
    });
}

// ========================================
// REJECT PAYMENT
// ========================================

if (rejectPaymentBtn) {
    rejectPaymentBtn.addEventListener("click", async () => {
        if (!selectedWithdrawalId) {
            alert("No withdrawal verification request selected.");
            return;
        }

        rejectPaymentBtn.disabled = true;

        if (confirmPaymentBtn) {
            confirmPaymentBtn.disabled = true;
        }

        try {
            await updateDoc(
                doc(
                    db,
                    "withdrawalVerifications",
                    selectedWithdrawalId
                ),
                {
                    status: "rejected",
                    rejectedAt: serverTimestamp(),
                    rejectedBy: ADMIN_UID
                }
            );
        } catch (error) {
            console.error("Unable to reject payment:", error);
            alert("Unable to update payment status.");
        } finally {
            rejectPaymentBtn.disabled = false;

            if (confirmPaymentBtn) {
                confirmPaymentBtn.disabled = false;
            }
        }
    });
}

// ========================================
// LOGOUT
// ========================================

if (adminLogoutBtn) {
    adminLogoutBtn.addEventListener("click", async () => {
        await auth.signOut();
        window.location.href = "login.html";
    });
}

// ========================================
// FORMAT TIME
// ========================================

function formatMessageTime(timestamp) {
    if (!timestamp) return "";

    const date = typeof timestamp.toDate === "function"
        ? timestamp.toDate()
        : new Date(timestamp);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit"
    });
}

// ========================================
// ESCAPE HTML
// ========================================

function escapeHTML(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}