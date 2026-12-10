
const express = require("express");
const http = require("http");
const path = require("path");

const {
    attachTestSocket
} = require("./testSocket");

const {
    getMetrics
} = require("./metrics");

// Create the Express application.
const app = express();

// Create the HTTP server.
const server = http.createServer(app);

// Network configuration.
const PORT = 3000;
const HOST = "0.0.0.0";

// Enable temporary development sockets.
if (process.env.ENABLE_TEST_SOCKET === "1") {

    attachTestSocket(server);

    console.log("Development test socket enabled");
}

// Allow JSON requests.
app.use(express.json());

// Serve frontend files.
app.use(express.static(
    path.join(__dirname, "../public")
));

// Health endpoint.
app.get("/api/health", (req, res) => {

    res.json({
        status: "online",
        message: "Networks Chat server is running",
        timestamp: new Date().toISOString()
    });
});

// Development monitoring endpoint.
app.get("/api/metrics", (req, res) => {

    if (process.env.ENABLE_TEST_SOCKET !== "1") {
        return res.status(403).json({
            error: "Development metrics disabled"
        });
    }

    res.set("Cache-Control", "no-store");

    res.json(getMetrics());
});

// Start listening for connections.
server.listen(PORT, HOST, () => {

    console.log("--------------------------------");
    console.log("Networks Chat Server Started");
    console.log(`Host: ${HOST}`);
    console.log(`Port: ${PORT}`);
    console.log(`Local URL: http://localhost:${PORT}`);
    console.log(
        `Metrics: http://localhost:${PORT}/api/metrics`
    );
    console.log("--------------------------------");
});
