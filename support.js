
import { auth } from "./firebase.js";

import {
    getFirestore,
    collection,
    addDoc,
    query,
    where,
    onSnapshot,
    serverTimestamp,
    doc,
    updateDoc,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";


const db = getFirestore(auth.app);


// ========================================
// CLOUDINARY
// ========================================

const CLOUDINARY_CLOUD_NAME = "ca44wizk";
const CLOUDINARY_UPLOAD_PRESET = "noirbitcoin_support";


// ========================================
// ELEMENTS
// ========================================

const chatInput = document.getElementById("chatInput");
const sendMessageBtn = document.getElementById("sendMessageBtn");
const chatMessages = document.getElementById("chatMessages");

const photoBtn = document.getElementById("photoBtn");
const photoInput = document.getElementById("photoInput");

const photoPreview = document.getElementById("photoPreview");
const photoPreviewImage = document.getElementById("photoPreviewImage");
const removePhotoBtn = document.getElementById("removePhotoBtn");

const supportImageViewer = document.getElementById("supportImageViewer");
const supportFullImage = document.getElementById("supportFullImage");
const closeSupportImage = document.getElementById("closeSupportImage");


let selectedPhoto = null;
let previewObjectURL = null;

let currentUser = null;
let unsubscribeMessages = null;


// ========================================
// AUTH
// ========================================

onAuthStateChanged(auth, (user) => {

    if (!user) {

        window.location.href = "login.html";
        return;

    }

    currentUser = user;

    loadMessages();

});


// ========================================
// LOAD MESSAGES
// ========================================

function loadMessages() {

    if (!currentUser) return;

    if (unsubscribeMessages) {
        unsubscribeMessages();
    }

    const messagesQuery = query(
        collection(db, "supportMessages"),
        where("userId", "==", currentUser.uid)
    );

    unsubscribeMessages = onSnapshot(

        messagesQuery,

        (snapshot) => {

            chatMessages.innerHTML = "";

            const messages = [];

            snapshot.forEach((messageDoc) => {

                messages.push({
                    id: messageDoc.id,
                    ...messageDoc.data()
                });

            });


            // Sort oldest to newest

            messages.sort((a, b) => {

                const timeA =
                    a.timestamp?.toMillis?.() ??
                    Number.MAX_SAFE_INTEGER;

                const timeB =
                    b.timestamp?.toMillis?.() ??
                    Number.MAX_SAFE_INTEGER;

                return timeA - timeB;

            });


            if (messages.length === 0) {

                addSupportMessage(
                    "Hello! How can we help you today?"
                );

            } else {

                messages.forEach((message) => {

                    if (message.sender === "support") {

                        if (message.imageUrl) {

                            addSupportPhoto(message);

                        } else {

                            addSupportMessage(message);

                        }

                    } else {

                        if (message.imageUrl) {

                            addUserPhoto(message);

                        } else {

                            addUserMessage(message);

                        }

                    }

                });

            }


            chatMessages.scrollTop =
                chatMessages.scrollHeight;

        },

        (error) => {

            console.error("Support chat error:", error);

        }

    );

}


// ========================================
// SEND MESSAGE
// ========================================

async function sendMessage() {

    const text = chatInput.value.trim();

    if (!text && !selectedPhoto) return;

    if (!currentUser) {

        alert("Please wait for your account to load.");
        return;

    }

    sendMessageBtn.disabled = true;

    try {

        let photoURL = "";

        // ==================================
        // UPLOAD PHOTO
        // ==================================

        if (selectedPhoto) {

            if (selectedPhoto.size > 10 * 1024 * 1024) {

                alert("This photo is larger than 10 MB.");
                return;

            }

            const formData = new FormData();

            formData.append("file", selectedPhoto);

            formData.append(
                "upload_preset",
                CLOUDINARY_UPLOAD_PRESET
            );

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
                    result.error?.message ||
                    "Cloudinary upload failed."
                );

            }

            photoURL = result.secure_url;

        }


        // ==================================
        // SAVE MESSAGE
        // ==================================

        await addDoc(

            collection(db, "supportMessages"),

            {

                userId: currentUser.uid,

                userName:
                    currentUser.displayName || "Customer",

                userEmail:
                    currentUser.email || "",

                sender: "user",

                message: text,

                imageUrl: photoURL || null,

                timestamp: serverTimestamp()

            }

        );


        chatInput.value = "";

        clearPhotoPreview();

    } catch (error) {

        console.error("SEND MESSAGE ERROR:", error);

        alert("Unable to send. Please try again.");

    } finally {

        sendMessageBtn.disabled = false;

    }

}


// ========================================
// CREATE MESSAGE ACTIONS
// ========================================

function createMessageActions(message) {

    const actions = document.createElement("div");

    actions.className = "message-actions";


    const editButton = document.createElement("button");

    editButton.type = "button";
    editButton.className = "message-edit-btn";
    editButton.textContent = "Edit";


    const deleteButton = document.createElement("button");

    deleteButton.type = "button";
    deleteButton.className = "message-delete-btn";
    deleteButton.textContent = "Delete";


    // Edit only the customer's own message

    editButton.addEventListener("click", async () => {

        if (
            !currentUser ||
            message.sender !== "user" ||
            message.userId !== currentUser.uid
        ) {
            return;
        }

        const updatedText = prompt(
            "Edit your message:",
            message.message || ""
        );

        if (updatedText === null) return;

        const cleanedText = updatedText.trim();

        if (!cleanedText && !message.imageUrl) {

            alert("Your message cannot be empty.");
            return;

        }

        try {

            await updateDoc(

                doc(db, "supportMessages", message.id),

                {
                    message: cleanedText,
                    edited: true,
                    editedAt: serverTimestamp()
                }

            );

        } catch (error) {

            console.error("EDIT MESSAGE ERROR:", error);

            alert("Unable to edit your message.");

        }

    });


    // Delete only the customer's own message

    deleteButton.addEventListener("click", async () => {

        if (
            !currentUser ||
            message.sender !== "user" ||
            message.userId !== currentUser.uid
        ) {
            return;
        }

        const confirmed = confirm(
            "Are you sure you want to delete this message?"
        );

        if (!confirmed) return;

        try {

            await deleteDoc(

                doc(db, "supportMessages", message.id)

            );

        } catch (error) {

            console.error("DELETE MESSAGE ERROR:", error);

            alert("Unable to delete your message.");

        }

    });


    actions.appendChild(editButton);
    actions.appendChild(deleteButton);

    return actions;

}


// ========================================
// SUPPORT MESSAGE
// ========================================

function addSupportMessage(message) {

    const messageRow = document.createElement("div");

    messageRow.className =
        "message-row support-message";


    const avatar = document.createElement("div");

    avatar.className = "message-avatar";

    avatar.innerHTML =
        '<i class="fa-solid fa-headset"></i>';


    const content = document.createElement("div");

    content.className = "message-content";


    const name = document.createElement("span");

    name.className = "message-name";

    name.textContent = "NoirBitcoin Support";


    const bubble = document.createElement("div");

    bubble.className = "message-bubble";

    bubble.textContent = message.message || "";


    content.appendChild(name);
    content.appendChild(bubble);

    messageRow.appendChild(avatar);
    messageRow.appendChild(content);

    chatMessages.appendChild(messageRow);

}


// ========================================
// USER MESSAGE
// ========================================

function addUserMessage(message) {

    const messageRow = document.createElement("div");

    messageRow.className =
        "message-row user-message";


    const content = document.createElement("div");

    content.className = "message-content";


    const bubble = document.createElement("div");

    bubble.className = "message-bubble";

    bubble.textContent = message.message || "";


    content.appendChild(bubble);


    // Edited indicator

    if (message.edited) {

        const editedLabel = document.createElement("span");

        editedLabel.className = "message-edited-label";

        editedLabel.textContent = "Edited";

        content.appendChild(editedLabel);

    }


    // Customer-only actions

    content.appendChild(
        createMessageActions(message)
    );


    messageRow.appendChild(content);

    chatMessages.appendChild(messageRow);

}


// ========================================
// SUPPORT PHOTO
// ========================================

function addSupportPhoto(message) {

    const messageRow = document.createElement("div");

    messageRow.className =
        "message-row support-message";


    const avatar = document.createElement("div");

    avatar.className = "message-avatar";

    avatar.innerHTML =
        '<i class="fa-solid fa-headset"></i>';


    const content = document.createElement("div");

    content.className = "message-content";


    const name = document.createElement("span");

    name.className = "message-name";

    name.textContent = "NoirBitcoin Support";


    const image = createChatImage(
        message.imageUrl,
        "Support photo"
    );


    content.appendChild(name);

    content.appendChild(image);


    if (message.message) {

        const caption = document.createElement("div");

        caption.className = "message-bubble";

        caption.textContent = message.message;

        content.appendChild(caption);

    }


    messageRow.appendChild(avatar);

    messageRow.appendChild(content);

    chatMessages.appendChild(messageRow);

}


// ========================================
// USER PHOTO
// ========================================

function addUserPhoto(message) {

    const messageRow = document.createElement("div");

    messageRow.className =
        "message-row user-message";


    const content = document.createElement("div");

    content.className = "message-content";


    const image = createChatImage(
        message.imageUrl,
        "Customer photo"
    );

    content.appendChild(image);


    // Optional photo caption

    if (message.message) {

        const caption = document.createElement("div");

        caption.className = "message-bubble";

        caption.textContent = message.message;

        content.appendChild(caption);

    }


    if (message.edited) {

        const editedLabel = document.createElement("span");

        editedLabel.className = "message-edited-label";

        editedLabel.textContent = "Edited";

        content.appendChild(editedLabel);

    }


    // Edit and delete controls for own photo messages

    content.appendChild(
        createMessageActions(message)
    );


    messageRow.appendChild(content);

    chatMessages.appendChild(messageRow);

}


// ========================================
// CHAT IMAGE
// ========================================

function createChatImage(imageUrl, altText) {

    const image = document.createElement("img");

    image.className = "support-chat-image";

    image.src = imageUrl;

    image.alt = altText;

    image.loading = "lazy";

    image.addEventListener("click", () => {

        openSupportImage(imageUrl);

    });

    return image;

}


// ========================================
// PHOTO BUTTON
// ========================================

if (photoBtn && photoInput) {

    photoBtn.addEventListener("click", () => {

        photoInput.click();

    });


    photoInput.addEventListener("change", () => {

        const file = photoInput.files[0];

        if (!file) return;


        if (!file.type.startsWith("image/")) {

            alert("Please select an image.");

            photoInput.value = "";

            return;

        }


        if (file.size > 10 * 1024 * 1024) {

            alert("This photo is larger than 10 MB.");

            photoInput.value = "";

            return;

        }


        selectedPhoto = file;


        if (previewObjectURL) {

            URL.revokeObjectURL(previewObjectURL);

        }


        previewObjectURL = URL.createObjectURL(file);

        photoPreviewImage.src = previewObjectURL;

        photoPreview.style.display = "flex";

    });

}


// ========================================
// REMOVE PHOTO
// ========================================

if (removePhotoBtn) {

    removePhotoBtn.addEventListener(
        "click",
        clearPhotoPreview
    );

}


// ========================================
// CLEAR PHOTO PREVIEW
// ========================================

function clearPhotoPreview() {

    selectedPhoto = null;

    photoInput.value = "";

    photoPreviewImage.src = "";

    photoPreview.style.display = "none";


    if (previewObjectURL) {

        URL.revokeObjectURL(previewObjectURL);

        previewObjectURL = null;

    }

}


// ========================================
// TEXT SEND EVENTS
// ========================================

sendMessageBtn.addEventListener(
    "click",
    sendMessage
);


chatInput.addEventListener("keydown", (event) => {

    if (event.key === "Enter" && !event.shiftKey) {

        event.preventDefault();

        sendMessage();

    }

});


// ========================================
// FULL IMAGE VIEWER
// ========================================

function openSupportImage(imageUrl) {

    if (!supportImageViewer || !supportFullImage) {
        return;
    }

    supportFullImage.src = imageUrl;

    supportImageViewer.classList.add("active");

}


function closeSupportImageViewer() {

    if (!supportImageViewer || !supportFullImage) {
        return;
    }

    supportImageViewer.classList.remove("active");

    supportFullImage.src = "";

}


if (closeSupportImage) {

    closeSupportImage.addEventListener(
        "click",
        closeSupportImageViewer
    );

}


if (supportImageViewer) {

    supportImageViewer.addEventListener("click", (event) => {

        if (event.target === supportImageViewer) {

            closeSupportImageViewer();

        }

    });

}
