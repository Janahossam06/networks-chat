
async function validateRegistration(event) {

    // Prevent the browser from refreshing the page
    event.preventDefault();

    // Get the form values
    const username = document.getElementById("username").value;
    const email = document.getElementById("email").value;
    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    const message = document.getElementById("registrationMessage");

    // Check whether passwords match
    if (password !== confirmPassword) {
        message.textContent = "Passwords do not match!";
        message.style.color = "red";
        return;
    }

    // Send registration data to the backend
    try {
        const response = await fetch("/api/auth/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                username: username,
                email: email,
                password: password
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            message.textContent = data.message || "Registration failed.";
            message.style.color = "red";
            return;
        }

        message.textContent = "Registration successful! You can now log in.";
        message.style.color = "green";

    } catch (error) {
        message.textContent = "Could not connect to the server.";
        message.style.color = "red";
        console.error("Registration error:", error);
    }
}


async function loginUser(event) {

    // Prevent the page from refreshing
    event.preventDefault();

    // Get login information
    const identifier = document.getElementById("identifier").value;
    const password = document.getElementById("password").value;
    const protocol = document.getElementById("protocol").value;

    const message = document.getElementById("loginMessage");

    try {
        // Send login request to the backend
        const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                identifier: identifier,
                password: password
            })
        });

        const data = await response.json();

        // Check whether login was successful
        if (!response.ok || !data.success) {
            message.textContent = data.message || "Login failed.";
            message.style.color = "red";
            return;
        }

        // Store the authentication token
        sessionStorage.setItem("authToken", data.token);

        // Store the selected communication protocol
        sessionStorage.setItem("selectedProtocol", protocol);

        // Save the logged-in user's information
        sessionStorage.setItem("currentUser", JSON.stringify(data.user));

        message.textContent = "Login successful!";
        message.style.color = "green";

        // Open the chat page
        window.location.href = "chat.html";

    } catch (error) {
        message.textContent = "Could not connect to the server.";
        message.style.color = "red";
        console.error("Login error:", error);
    }
}
