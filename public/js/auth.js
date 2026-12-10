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