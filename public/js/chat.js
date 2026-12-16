




function openChat(name, clickedContact, userId) {
    currentContact = name;
    currentContactId = userId;
    currentGroupId = null;
    currentChatType = "user";

    
    document.getElementById("chatName").textContent = name;

    
    const status = clickedContact.classList.contains("online")
    ? "online"
    : "offline";

const chatStatus = document.getElementById("chatStatus");

chatStatus.textContent = status === "online" ? "Online" : "Offline";

chatStatus.className = "chat-status " + status;
    document.getElementById("groupMembers").textContent = "";

    
    const messagesArea = document.getElementById("messages");

    // Clear the previous conversation
    messagesArea.innerHTML = "";

    

    // Highlight the selected contact
    document.querySelectorAll(".contact").forEach(contact => {
        contact.classList.remove("active");
    });

    // Highlight the clicked contact
    clickedContact.classList.add("active");
    // Retrieve saved messages for the selected contact
loadPrivateHistory(userId);
}


// Function to open a group conversation

async function openGroupChat(groupName, clickedGroup, groupId) {
    currentContact = groupName;
    currentContactId = null;
    currentGroupId = groupId;
    currentChatType = "group";

    document.getElementById("chatName").textContent = groupName;
    document.getElementById("chatStatus").textContent = "Group Chat";

    const messagesArea = document.getElementById("messages");
    const groupMembersElement =
        document.getElementById("groupMembers");

    messagesArea.innerHTML = "";
    displayedMessageIds.clear();
    groupMembersElement.textContent = "";

    document.querySelectorAll(".contact, .group-item")
        .forEach(item => item.classList.remove("active"));

    clickedGroup.classList.add("active");

    const headers = {
        Authorization: "Bearer " + authToken
    };

    try {
        const [membersResponse, messagesResponse] =
            await Promise.all([
                fetch(`/api/groups/${groupId}/members`, {
                    headers
                }),
                fetch(`/api/groups/${groupId}/messages`, {
                    headers
                })
            ]);

        const membersData = await membersResponse.json();
        const messagesData = await messagesResponse.json();

        if (
            currentChatType !== "group" ||
            String(currentGroupId) !== String(groupId)
        ) return;

        if (membersData.success) {
            groupMembersElement.textContent =
                membersData.members
                    .map(member => member.username)
                    .join(", ");
        }

        if (messagesData.success) {
            messagesArea.innerHTML = "";
            displayedMessageIds.clear();

            messagesData.messages.forEach(message => {
                renderChatMessage({
                    id: message.clientMessageId ||
                        `db-${message.messageId}`,
                    senderId: String(message.senderId),
                    recipientId: String(groupId),
                    recipientType: "group",
                    content: message.content,
                    senderName: message.senderName
                });
            });

            outgoingMessages.forEach(message => {
                renderChatMessage(message, message.status);
            });
        }

    } catch (error) {
        console.error("Error loading group chat:", error);
    }
}

// Get the logged-in user's information
const loggedInUser = JSON.parse(sessionStorage.getItem("currentUser") || "null");

// Store the logged-in user's ID
const currentUserId = loggedInUser ? loggedInUser.userId : null;

console.log("Logged-in user ID:", currentUserId);

/// Store the currently selected conversation
let currentContact = null;
let currentContactId = null;
let currentGroupId = null;
let currentChatType = "user";


// Connect to the server using Socket.IO
const authToken = sessionStorage.getItem("authToken");
const selectedProtocol = sessionStorage.getItem("selectedProtocol");


const chatProtocolSelect = document.getElementById("chatProtocol");

if (chatProtocolSelect && selectedProtocol) {
    chatProtocolSelect.value = selectedProtocol;
}
let socket = null;
let customWs = null;

const pendingCustomMessages = new Map();

// Store delivery ACK start times for outgoing messages.
const pendingDeliveryTimes = new Map();


// Record the delivery ACK time for a message only once.
async function recordDeliveryAck(messageId) {

    const startTime = pendingDeliveryTimes.get(messageId);

    // Ignore unknown messages or confirmations already recorded.
    if (startTime === undefined) {
        return;
    }

    // Remove the message immediately to prevent duplicate recording.
    pendingDeliveryTimes.delete(messageId);

    const deliveryAckTime = Number(
        (performance.now() - startTime).toFixed(2)
    );

    try {
        const response = await fetch("/api/metrics/delivery-ack", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer " + sessionStorage.getItem("authToken")
            },
            body: JSON.stringify({
                time: deliveryAckTime
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            console.error("Could not record delivery ACK time:", data);
            return;
        }

        console.log(
            "Delivery ACK time recorded:",
            data.time,
            "ms"
        );

    } catch (error) {
        console.error("Error recording delivery ACK time:", error);
    }
}



const presenceStates = new Map();
const displayedMessageIds = new Set();
const outgoingMessages = new Map();

let reliableClient = null;

// Find a contact and update its last-message preview.
function updatePreview(userId, content) {
    const contact = document.querySelector(
        `.contact[data-user-id="${userId}"] .last-message`
    );

    if (contact) {
        contact.textContent = content;
    }
}

// Handle presence for both protocols.
function handlePresence(userId, status) {
    userId = String(userId);
    presenceStates.set(userId, status);

    const contact = document.querySelector(
        `.contact[data-user-id="${userId}"]`
    );

    if (contact) {
        contact.classList.remove("online", "offline");
        contact.classList.add(status);
    }

    if (
        currentChatType === "user" &&
        String(currentContactId) === userId
    ) {
        const header = document.getElementById("chatStatus");
        header.textContent =
            status === "online" ? "Online" : "Offline";
        header.className = "chat-status " + status;
    }
}

// Check whether a message belongs to the open conversation.
function belongsToCurrentChat(message) {
    if (message.recipientType === "group") {
        return currentChatType === "group" &&
            String(currentGroupId) ===
            String(message.recipientId);
    }

    const partnerId =
        String(message.senderId) === String(currentUserId)
            ? message.recipientId
            : message.senderId;

    return currentChatType === "user" &&
        String(currentContactId) === String(partnerId);
}

// Display messages without creating duplicate bubbles.
function renderChatMessage(message, status) {
    if (!belongsToCurrentChat(message)) return;

    const key = String(message.senderId) + ":" + message.id;

    if (displayedMessageIds.has(key)) return;
    displayedMessageIds.add(key);

    const messagesArea = document.getElementById("messages");
    const element = document.createElement("div");

    const isMine =
        String(message.senderId) === String(currentUserId);

    element.className = "message " +
        (isMine ? "sent" : "received");

    element.dataset.messageId = message.id;

    if (message.recipientType === "group") {
        const name = document.createElement("small");
        const user = availableUsers.find(
            u => String(u.userId) === String(message.senderId)
        );

        name.textContent = isMine
            ? "You"
            : user?.username || message.senderName || "User";

        element.appendChild(name);
    }

    const content = document.createElement("div");
    content.textContent = message.content;
    content.style.whiteSpace = "pre-wrap";

    element.appendChild(content);

    if (isMine && status) {
        const statusElement = document.createElement("small");
        statusElement.className = "message-status";
        statusElement.textContent = status;
        element.appendChild(statusElement);
    }

    messagesArea.appendChild(element);
    messagesArea.scrollTop = messagesArea.scrollHeight;
}

// Handle both real-time and synchronized messages.
function handleIncomingMessage(message) {
    if (message.recipientType === "user") {
        updatePreview(message.senderId, message.content);
    }

    renderChatMessage(message);
}

// Update acknowledgement status.
function handleMessageStatus(id, status) {
    const message = outgoingMessages.get(id);

    if (message) {
        if (message.status !== "Delivered") {
            message.status =
                status.charAt(0).toUpperCase() +
                status.slice(1);
        }
    }

    document.querySelectorAll(".message.sent").forEach(element => {
        if (element.dataset.messageId === id) {
            const label = element.querySelector(".message-status");

            if (label && label.textContent !== "Delivered") {
                label.textContent =
                    status.charAt(0).toUpperCase() +
                    status.slice(1);
            }
        }
    });

    if (status === "delivered") {
        recordDeliveryAck(id);
    }

    if (status === "failed") {
        pendingDeliveryTimes.delete(id);
    }
}

// Initialize ONE reliable messaging client.
if (authToken && currentUserId) {
    const options = {
        token: authToken,
        userId: String(currentUserId),
        onMessage: handleIncomingMessage,
        onStatus: handleMessageStatus,
        onPresence: handlePresence
    };

    if (selectedProtocol === "socketio") {
        reliableClient = new ReliableSocketIOClient({
            ...options,
            url: location.origin
        });
    } else if (selectedProtocol === "websocket") {
        const protocol =
            location.protocol === "https:" ? "wss:" : "ws:";

        reliableClient = new ReliableWsClient({
            ...options,
            url: `${protocol}//${location.host}/ws`
        });
    }
}

// Send through the reliable client.
function sendMessage() {
    const input = document.getElementById("messageInput");
    const text = input.value;

    if (!text.trim()) return;

    const recipientId = currentChatType === "group"
        ? currentGroupId
        : currentContactId;

    if (!recipientId) {
        alert("Please select a contact or group first.");
        return;
    }

    if (!reliableClient) {
        alert("Messaging client is unavailable.");
        return;
    }

    const startTime = performance.now();

    const id = reliableClient.sendChat(
        String(recipientId),
        text,
        currentChatType
    );

    const message = {
        id: id,
        senderId: String(currentUserId),
        recipientId: String(recipientId),
        recipientType: currentChatType,
        content: text,
        status: "Sending"
    };

    outgoingMessages.set(id, message);
    pendingDeliveryTimes.set(id, startTime);

    renderChatMessage(message, "Sending");

    if (currentChatType === "user") {
        updatePreview(recipientId, text);
    }

    input.value = "";
}


function handleKeyPress(event) {
    if (event.key === "Enter") {
        sendMessage();
    } }

// Function to search for contacts
function searchContacts() {

    // Get the text entered in the search box
    const searchText = document.getElementById("searchInput").value.toLowerCase();

    // Get all contacts
    const contacts = document.querySelectorAll(".contact");

    // Check every contact
    contacts.forEach(contact => {

        // Get the contact's name
        const name = contact.querySelector("h3").textContent.toLowerCase();

        // Check if the name matches the search text
        if (name.includes(searchText)) {
            contact.style.display = "block";
        } else {
            contact.style.display = "none";
        }

    });
}

// Store registered users for group creation
let availableUsers = [];

// Load registered users from the backend
async function loadContacts() {

    const contactsList = document.getElementById("contactsList");

    const token = sessionStorage.getItem("authToken");

    if (!token) {
        console.error("No authentication token found. Please log in again.");
        return;
    }

    try {
        const response = await fetch("/api/users", {
            headers: {
                Authorization: "Bearer " + token
            }
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            console.error("Could not load contacts:", data.message);
            return;
        }
contactsList.innerHTML = "";

availableUsers = data.users;
const chatsResponse = await fetch("/api/chats", {
    headers: {
        Authorization: "Bearer " + token
    }
});

const chatsData = await chatsResponse.json();

const lastMessages = new Map(
    (chatsData.chats || []).map(chat => [
        String(chat.partnerId),
        chat.lastMessage?.content
    ])
);

data.users.forEach(user => {

            const contactElement = document.createElement("div");
            contactElement.className = "contact";

            contactElement.dataset.userId = String(user.userId);
contactElement.classList.add(
    presenceStates.get(String(user.userId)) || "offline"
);

            const nameElement = document.createElement("h3");
            nameElement.textContent = user.username;

            const lastMessage = document.createElement("p");
            lastMessage.className = "last-message";
lastMessage.textContent =
    lastMessages.get(String(user.userId)) ||
    "No messages yet";
            contactElement.appendChild(nameElement);
            contactElement.appendChild(lastMessage);

          contactElement.addEventListener("click", function () {
    console.log("Selected contact:", user.username);
    console.log("Selected contact ID:", user.userId);

    openChat(user.username, contactElement, user.userId);
});

            contactsList.appendChild(contactElement);
        });

    } catch (error) {
        console.error("Error loading contacts:", error);
    }
}

// Load contacts when the chat page opens
loadContacts();

// Load groups from the database
async function loadGroups() {

    const groupsList = document.getElementById("groupsList");
    const token = sessionStorage.getItem("authToken");

    if (!token) {
        console.error("No authentication token found.");
        return;
    }

    try {
        const response = await fetch("/api/groups", {
            headers: {
                Authorization: "Bearer " + token
            }
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            console.error("Failed to load groups:", data);
            return;
        }

        groupsList.innerHTML = "";

        data.groups.forEach(group => {

            const groupElement = document.createElement("div");
            groupElement.classList.add("group-item");

            groupElement.innerHTML = `
                <h3>${group.groupName}</h3>
                <p>Group chat</p>
            `;

            groupElement.addEventListener("click", function () {
    openGroupChat(group.groupName, groupElement, group.groupId);
});
            groupsList.appendChild(groupElement);
        });

    } catch (error) {
        console.error("Error loading groups:", error);
    }
}

// Load groups when the chat page opens
loadGroups();

// Load private conversation history from the backend

async function loadPrivateHistory(userId) {
    const token = sessionStorage.getItem("authToken");
    const messagesArea = document.getElementById("messages");

    try {
        const response = await fetch(
            `/api/chats/${userId}/messages`,
            {
                headers: {
                    Authorization: "Bearer " + token
                }
            }
        );

        const data = await response.json();

        if (!response.ok || !data.success) return;

        // Do not overwrite a different conversation.
        if (
            currentChatType !== "user" ||
            String(currentContactId) !== String(userId)
        ) return;

        messagesArea.innerHTML = "";
        displayedMessageIds.clear();

        data.messages.forEach(message => {
            renderChatMessage({
                id: message.clientMessageId ||
                    `db-${message.messageId}`,
                senderId: String(message.senderId),
                recipientId: String(message.receiverId),
                recipientType: "user",
                content: message.content
            });
        });

        // Preserve outgoing messages still awaiting confirmation.
        outgoingMessages.forEach(message => {
            renderChatMessage(message, message.status);
        });

        if (data.messages.length > 0) {
            updatePreview(
                userId,
                data.messages[data.messages.length - 1].content
            );
        }

    } catch (error) {
        console.error("Error loading history:", error);
    }
}

// Show the group creation form
function showCreateGroupForm() {

    const form = document.getElementById("createGroupForm");
    const checkboxes = document.getElementById("groupMembersCheckboxes");

    form.style.display = "block";
    checkboxes.innerHTML = "";

    // Display available users as checkboxes
    availableUsers.forEach(user => {

        const label = document.createElement("label");

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = user.userId;

        label.appendChild(checkbox);
        label.appendChild(
            document.createTextNode(" " + user.username)
        );

        checkboxes.appendChild(label);
        checkboxes.appendChild(document.createElement("br"));
    });
}

// Hide the group creation form
function hideCreateGroupForm() {
    document.getElementById("createGroupForm").style.display = "none";
}
// Create a new group
async function createGroup() {

    const groupName = document.getElementById("newGroupName").value.trim();
    const token = sessionStorage.getItem("authToken");

    // Get selected member IDs as numbers
    const selectedMemberIds = Array.from(
        document.querySelectorAll(
            "#groupMembersCheckboxes input:checked"
        )
    ).map(checkbox => Number(checkbox.value));

    if (!groupName) {
        alert("Please enter a group name.");
        return;
    }

    // The logged-in user is added automatically by the backend.
    if (selectedMemberIds.length < 2) {
        alert("Please select at least 2 other members.");
        return;
    }

    try {
        const response = await fetch("/api/groups", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer " + token
            },
            body: JSON.stringify({
                groupName: groupName,
                memberIds: selectedMemberIds
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            console.error("Group creation failed:", data);
            alert(data.message || "Could not create group.");
            return;
        }

        alert("Group created successfully!");

        document.getElementById("newGroupName").value = "";

        hideCreateGroupForm();

        // Refresh the sidebar to show the new group
        await loadGroups();

    } catch (error) {
        console.error("Error creating group:", error);
        alert("An error occurred while creating the group.");
    }
}