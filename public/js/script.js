
// Temporary sample online/offline statuses
const contactStatuses = {
    Ahmed: "online",
    Sarah: "offline",
    Omar: "online",
    Menna: "online",
    Youssef: "offline",
    Salma: "online",
    Ali: "offline",
    Nour: "online"
};

// Display online/offline indicators beside contacts
function updateContactStatusIndicators() {

    const contacts = document.querySelectorAll(".contact");

    contacts.forEach(contact => {

        const name = contact.querySelector("h3").textContent;
        const status = contactStatuses[name];

        contact.classList.remove("online", "offline");

        if (status) {
            contact.classList.add(status);
        }

    });
}

// Apply the sample statuses
updateContactStatusIndicators();

const conversations = {

    Ahmed: [
        { text: "Hey! How are you?", type: "received" },
        { text: "I'm good, thanks!", type: "sent" },
        { text: "Are you working on the project?", type: "received" }
    ],

    Sarah: [
        { text: "Hi! How was your day?", type: "received" },
        { text: "It was great!", type: "sent" }
    ],

    Omar: [
        { text: "Thanks for your message.", type: "received" },
        { text: "You're welcome!", type: "sent" }
    ],

    Menna: [
        { text: "Did you finish the assignment?", type: "received" },
        { text: "Almost done!", type: "sent" }
    ],

    Youssef: [
        { text: "Let's meet tomorrow.", type: "received" }
    ],

    Salma: [
        { text: "Thank you!", type: "received" },
        { text: "No problem!", type: "sent" }
    ],

    Ali: [
        { text: "I'll send you the files.", type: "received" }
    ],

    
    Nour: [
        { text: "See you soon!", type: "received" }
    ],

    
    ProjectTeam: [
        { text: "Hey everyone! Let's discuss our project.", type: "received", sender: "Ahmed" },
        { text: "Sure! I finished the frontend.", type: "received", sender: "Sarah" },
        { text: "I'm working on the group chat interface.", type: "sent", sender: "You" }
    ],

    StudyGroup: [
        { text: "Are we studying together today?", type: "received", sender: "Omar" },
        { text: "Yes, let's meet at 4 PM.", type: "received", sender: "Nour" }
    ],

    Friends: [
        { text: "Hey everyone!", type: "received", sender: "Ali" },
        { text: "How is everyone doing?", type: "received", sender: "Salma" }
    ]

};





function openChat(name,clickedContact) {
    currentContact = name;

    
    document.getElementById("chatName").textContent = name;

    
    const status = contactStatuses[name];

const chatStatus = document.getElementById("chatStatus");

chatStatus.textContent = status === "online" ? "Online" : "Offline";

chatStatus.className = "chat-status " + status;
    document.getElementById("groupMembers").textContent = "";

    
    const messagesArea = document.getElementById("messages");

    // Clear the previous conversation
    messagesArea.innerHTML = "";

    // Display the selected conversation
    conversations[name].forEach(message => {

        const messageElement = document.createElement("div");

        messageElement.className = "message " + message.type;

        messageElement.textContent = message.text;

        messagesArea.appendChild(messageElement);
messagesArea.scrollTop = messagesArea.scrollHeight;
    });

    // Highlight the selected contact
    document.querySelectorAll(".contact").forEach(contact => {
        contact.classList.remove("active");
    });

    // Highlight the clicked contact
    clickedContact.classList.add("active");
}

// Function to open a group conversation
function openGroupChat(groupName, clickedGroup) {

    // Store the currently selected group
    currentContact = groupName;

    // Display the group name
    const groupNames = {
        ProjectTeam: "Project Team",
        StudyGroup: "Study Group",
        Friends: "Friends"
    };

    document.getElementById("chatName").textContent = groupNames[groupName];

    // Display group information
    document.getElementById("chatStatus").textContent = "Group Chat";
    
const groupMembers = {
    ProjectTeam: "Ahmed, Sarah, Menna, Omar · 4 members",
    StudyGroup: "Omar, Nour, Menna, Sarah, Ali · 5 members",
    Friends: "Ali, Salma, Ahmed, Nour, Menna, Omar · 6 members"
};

document.getElementById("groupMembers").textContent = groupMembers[groupName];


    // Get the messages area
    const messagesArea = document.getElementById("messages");

    // Clear the previous conversation
    messagesArea.innerHTML = "";

    // Display the selected group's messages
    conversations[groupName].forEach(message => {

        const messageElement = document.createElement("div");

        messageElement.className = "message " + message.type;

        // Display the sender's name
const senderName = document.createElement("small");
senderName.textContent = message.sender;

// Display the message text
const messageText = document.createElement("div");
messageText.textContent = message.text;

// Add sender and message inside the message element
messageElement.appendChild(senderName);
messageElement.appendChild(messageText);

        messagesArea.appendChild(messageElement);
    });

    // Scroll to the latest message
    messagesArea.scrollTop = messagesArea.scrollHeight;

    // Remove active highlighting from contacts and groups
    document.querySelectorAll(".contact, .group-item").forEach(item => {
        item.classList.remove("active");
    });

    // Highlight the selected group
    clickedGroup.classList.add("active");
}




// Store the currently selected contact
let currentContact = "Ahmed";


// Function to send a message

// Function to send a message
function sendMessage() {

    // Get the message input
    const input = document.getElementById("messageInput");

    // Get the message text
    const text = input.value.trim();

    // Do not send an empty message
    if (text === "") {
        return;
    }

    // Check whether the selected conversation is a group
    const isGroup = currentContact === "ProjectTeam" ||
                    currentContact === "StudyGroup" ||
                    currentContact === "Friends";

    // Create a new message object
   const newMessage = {
    text:text,
    type: "sent",
    status: "Sent"
};
    // Add the sender name for group messages
    if (isGroup) {
        newMessage.sender = "You";
    }

    // Save the message in the selected conversation
    conversations[currentContact].push(newMessage);

    // Create a new message element
    const messageElement = document.createElement("div");

    // Give it the sent message design
    messageElement.className = "message sent";

    // Display sender name in group conversations
    if (isGroup) {

        const senderName = document.createElement("small");
        senderName.textContent = "You";

        messageElement.appendChild(senderName);
    }

    // Display the message text
    const messageText = document.createElement("div");
    messageText.textContent = text;

    messageElement.appendChild(messageText);

    // Display the message delivery status
const statusElement = document.createElement("small");
statusElement.classList.add("message-status");
statusElement.textContent = newMessage.status;

messageElement.appendChild(statusElement);
    

    // Add the message to the messages area
    const messagesArea = document.getElementById("messages");
    messagesArea.appendChild(messageElement);

    // Scroll to the latest message
    messagesArea.scrollTop = messagesArea.scrollHeight;

    // Update the preview if a private contact is selected
    const activeContactPreview = document.querySelector(
        ".contact.active .last-message"
    );

    if (activeContactPreview) {
        activeContactPreview.textContent = text;
    }

    // Clear the input field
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
// Function to validate registration

function validateRegistration() {

    // Get the password
    const password = document.getElementById("password").value;

    // Get the confirmation password
    const confirmPassword = document.getElementById("confirmPassword").value;

    // Get the message element
    const message = document.getElementById("registrationMessage");

    // Check if the passwords match
    if (password !== confirmPassword) {

        message.textContent = "Passwords do not match!";
        message.style.color = "red";

        return false;
    }

    // Display success message
    message.textContent = "Passwords match!";
    message.style.color = "green";

    return true;
}
