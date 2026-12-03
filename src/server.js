
const express = require("express");
const http = require("http");
const path = require("path");

// Create the Express application.
const app = express();

// Create the HTTP server.
const server = http.createServer(app);

// Network configuration.
const PORT = 3000;
const HOST = "0.0.0.0";

// Allow the server to process JSON requests.
app.use(express.json());

// Serve frontend files from the public folder.
app.use(express.static(path.join(__dirname, "../public")));

// Health endpoint to check whether the server is working.
app.get("/api/health", (req, res) => {
    res.json({
        status: "online",
        message: "Networks Chat server is running",
        timestamp: new Date().toISOString()
    });
});

// Start listening for client connections.
server.listen(PORT, HOST, () => {
    console.log("--------------------------------");
    console.log("Networks Chat Server Started");
    console.log(`Host: ${HOST}`);
    console.log(`Port: ${PORT}`);
    console.log(`Local URL: http://localhost:${PORT}`);
    console.log("--------------------------------");
});
