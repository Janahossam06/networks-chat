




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
    const groupMembersElement = document.getElementById("groupMembers");

    messagesArea.innerHTML = "";
    groupMembersElement.textContent = "";

    // Highlight the selected group
    document.querySelectorAll(".contact, .group-item").forEach(item => {
        item.classList.remove("active");
    });

    clickedGroup.classList.add("active");

    const token = sessionStorage.getItem("authToken");

    // Load group members first
    let memberNames = {};

    try {
        const response = await fetch(`/api/groups/${groupId}/members`, {
            headers: {
                Authorization: "Bearer " + token
            }
        });

        const data = await response.json();

        if (response.ok && data.success) {
            console.log("Group members:", data.members);

            data.members.forEach(member => {
                memberNames[String(member.userId)] = member.username;
            });

            groupMembersElement.textContent =
                data.members.map(member => member.username).join(", ");
        }

    } catch (error) {
        console.error("Error loading group members:", error);
    }

    // Load group messages
    try {
        const response = await fetch(`/api/groups/${groupId}/messages`, {
            headers: {
                Authorization: "Bearer " + token
            }
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            console.error("Could not load group messages:", data);
            return;
        }

        console.log("Group messages:", data.messages);

        data.messages.forEach(message => {

            const messageElement = document.createElement("div");

            messageElement.className =
                "message " +
                (String(message.senderId) === String(currentUserId)
                    ? "sent"
                    : "received");

            const senderName = document.createElement("small");
            senderName.textContent =
                message.senderName ||
                memberNames[String(message.senderId)] ||
                "User";

            const messageText = document.createElement("div");
            messageText.textContent = message.content;

            messageElement.appendChild(senderName);
            messageElement.appendChild(messageText);

            messagesArea.appendChild(messageElement);
        });

        messagesArea.scrollTop = messagesArea.scrollHeight;

    } catch (error) {
        console.error("Error loading group messages:", error);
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


if (selectedProtocol === "socketio" && authToken) {
    socket = io({
        auth: {
            token: authToken
        }
    });

    socket.on("connect", () => {
        console.log("Connected using Socket.IO:", socket.id);
    });

    socket.on("connect_error", (error) => {
        console.error("Socket.IO connection error:", error.message);
    });

    socket.on("disconnect", (reason) => {
        console.log("Socket.IO disconnected:", reason);
    });


socket.on("message", (message) => {
    console.log("New message received:", message);

    // Ignore messages sent by the current user
    if (String(message.senderId) === String(currentUserId)) {
        return;
    }

    // Check whether this message belongs to the open private chat
    const isPrivateMessage =
        currentChatType === "user" &&
        message.recipientType === "user" &&
        String(message.senderId) === String(currentContactId);

    // Check whether this message belongs to the open group chat
    const isGroupMessage =
        currentChatType === "group" &&
        message.recipientType === "group" &&
        String(message.recipientId) === String(currentGroupId);

    // Display the message if its conversation is currently open
    if (isPrivateMessage || isGroupMessage) {
        const messagesArea = document.getElementById("messages");

        const messageElement = document.createElement("div");
        messageElement.classList.add("message", "received");

        // Show sender name for group messages
        if (isGroupMessage) {
            const senderName = document.createElement("small");
            senderName.textContent = message.senderName || "User";
            messageElement.appendChild(senderName);
        }

        const messageText = document.createElement("div");
        messageText.textContent = message.content;
        messageElement.appendChild(messageText);

        messagesArea.appendChild(messageElement);
        messagesArea.scrollTop = messagesArea.scrollHeight;
    }

    // Confirm delivery to the server
    socket.emit("delivered", {
        id: message.id
    });
});

socket.on("delivered", (data) => {
    console.log("Message delivery confirmed:", data.id);

    recordDeliveryAck(data.id);
});

}


// Connect using Custom WebSocket
if (selectedProtocol === "websocket" && authToken) {

    const protocol = location.protocol === "https:" ? "wss:" : "ws:";

    customWs = new WebSocket(`${protocol}//${location.host}/ws`);

    customWs.onopen = () => {
        console.log("Custom WebSocket transport connected.");

        customWs.send(JSON.stringify({
            op: "CONNECT",
            token: authToken,
            lastSeq: 0
        }));
    };

    
customWs.onmessage = (event) => {
    const frame = JSON.parse(event.data);

    console.log("Custom WebSocket received:", frame);

    if (frame.op === "ACK" && frame.stage === "connected") {
        console.log("Authenticated using Custom WebSocket:", frame.userId);
    }

    else if (frame.op === "SYNC") {
        console.log("Custom WebSocket sync received:", frame.messages);
    }

    else if (frame.op === "MESSAGE") {
        const message = frame.message;

        console.log("Custom WebSocket message received:", message);

        // Check whether this is for the currently open private chat
        const isPrivateMessage =
            currentChatType === "user" &&
            message.recipientType === "user" &&
            String(message.senderId) === String(currentContactId);

        // Check whether this is for the currently open group chat
        const isGroupMessage =
            currentChatType === "group" &&
            message.recipientType === "group" &&
            String(message.recipientId) === String(currentGroupId);

        // Display the message if its conversation is currently open
        if (isPrivateMessage || isGroupMessage) {
            const messagesArea = document.getElementById("messages");

            const messageElement = document.createElement("div");
            messageElement.classList.add("message", "received");

            // Show sender name for group messages
            if (isGroupMessage) {
                const senderName = document.createElement("small");
                senderName.textContent = message.senderName || "User";
                messageElement.appendChild(senderName);
            }

            const messageText = document.createElement("div");
            messageText.textContent = message.content;
            messageElement.appendChild(messageText);

            messagesArea.appendChild(messageElement);
            messagesArea.scrollTop = messagesArea.scrollHeight;
        }

        // Confirm delivery to the server
        customWs.send(JSON.stringify({
            op: "ACK",
            stage: "delivered",
            id: message.id
        }));
    }

    else if (frame.op === "ACK" && frame.stage === "stored") {
        console.log("Custom WebSocket message saved:", frame);

        const savedMessage = pendingCustomMessages.get(frame.id);

        if (savedMessage) {
            displaySentMessage(savedMessage.content);
            pendingCustomMessages.delete(frame.id);

            const input = document.getElementById("messageInput");
            input.value = "";
        } else {
            console.warn("No pending message found for ACK:", frame.id);
        }
    }

    else if (frame.op === "ACK" && frame.stage === "delivered") {
        console.log("Custom WebSocket delivery confirmed:", frame.id);
        recordDeliveryAck(frame.id);
    }

    else if (frame.op === "ERROR") {
        console.error("Custom WebSocket server error:", frame.reason);
    }

    else if (frame.op === "PRESENCE") {
        console.log("Custom WebSocket presence:", frame.userId, frame.status);

        const contact = document.querySelector(
            `.contact[data-user-id="${frame.userId}"]`
        );

        if (contact) {
            contact.classList.remove("online", "offline");
            contact.classList.add(frame.status);
        }
    }
};


    customWs.onerror = (error) => {
        console.error("Custom WebSocket error:", error);
    };

    customWs.onclose = (event) => {
        console.log("Custom WebSocket closed:", event.code, event.reason);
    };
}







function sendMessage() {
    const input = document.getElementById("messageInput");
    const text = input.value.trim();

    // Do not send empty messages
    if (text === "") {
        return;
    }

    // Check whether a private chat or group chat is selected
    const isPrivateChat =
        currentChatType === "user" && currentContactId;

    const isGroupChat =
        currentChatType === "group" && currentGroupId;

    if (!isPrivateChat && !isGroupChat) {
        alert("Please select a contact or group first.");
        return;
    }

    // Create the message in the format expected by the backend
    const message = {
        id: crypto.randomUUID(),
        senderId: String(currentUserId),
        recipientId: String(
            isGroupChat ? currentGroupId : currentContactId
        ),
        recipientType: isGroupChat ? "group" : "user",
        content: text,
        timestamp: new Date().toISOString()
    };
    // Start measuring delivery ACK time.
pendingDeliveryTimes.set(message.id, performance.now());

    // Socket.IO sending
    if (selectedProtocol === "socketio") {

        if (!socket || !socket.connected) {
            alert("Socket.IO is not connected. Please try again.");
            return;
        }

        socket.emit("message", message, (ack) => {
            if (!ack || !ack.ok) {
                console.error("Message was not saved:", ack);
                alert("Message could not be sent.");
                return;
            }

            console.log("Message saved successfully:", ack);
            displaySentMessage(text);
            input.value = "";
        });

    }

    // Custom WebSocket sending
    else if (selectedProtocol === "websocket") {

        if (!customWs || customWs.readyState !== WebSocket.OPEN) {
            alert("Custom WebSocket is not connected. Please try again.");
            return;
        }

        pendingCustomMessages.set(message.id, message);

        customWs.send(JSON.stringify({
            op: "MESSAGE",
            message: message
        }));

        console.log("Message sent through Custom WebSocket:", message);
    }
}

// Display a successfully saved sent message
function displaySentMessage(text) {
    const messagesArea = document.getElementById("messages");

    const messageElement = document.createElement("div");
    messageElement.className = "message sent";

    const messageText = document.createElement("div");
    messageText.textContent = text;

    const statusElement = document.createElement("small");
    statusElement.classList.add("message-status");
    statusElement.textContent = "Sent";

    messageElement.appendChild(messageText);
    messageElement.appendChild(statusElement);

    messagesArea.appendChild(messageElement);
    messagesArea.scrollTop = messagesArea.scrollHeight;

    // Update the contact's last-message preview
    const preview = document.querySelector(
        ".contact.active .last-message"
    );

    if (preview) {
        preview.textContent = text;
    }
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

data.users.forEach(user => {

            const contactElement = document.createElement("div");
            contactElement.className = "contact";

            contactElement.dataset.userId = String(user.userId);
contactElement.classList.add("offline");

            const nameElement = document.createElement("h3");
            nameElement.textContent = user.username;

            const lastMessage = document.createElement("p");
            lastMessage.className = "last-message";
            lastMessage.textContent = "No messages yet";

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
        const response = await fetch(`/api/chats/${userId}/messages`, {
            headers: {
                Authorization: "Bearer " + token
            }
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            console.error("Could not load conversation history:", data.message);
            return;
        }
        console.log("Messages returned by backend:", data.messages);
console.log("Number of saved messages:", data.messages.length);

       // Clear the chat window
messagesArea.innerHTML = "";

// Display messages from the database
data.messages.forEach(message => {

    const messageElement = document.createElement("div");

    messageElement.className =
        "message " + (String(message.senderId) === String(currentUserId) ? "sent" : "received");

    messageElement.textContent = message.content;

    messagesArea.appendChild(messageElement);
});

// Scroll to the latest message
messagesArea.scrollTop = messagesArea.scrollHeight;
    } catch (error) {
        console.error("Error loading conversation history:", error);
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