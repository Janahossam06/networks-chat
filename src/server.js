
const express = require("express");
const http = require("http");
const path = require("path");

const DbStore = require("./reliability/dbStore");
const createApi = require("./api");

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
// Initialize the shared SQLite database adapter.
const store = new DbStore();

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
// Connect the application's HTTP API endpoints.
app.use("/api", createApi(store));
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

// Handle unexpected API errors.
app.use("/api", (error, req, res, next) => {

    console.error("API error:", error);

    if (res.headersSent) {
        return next(error);
    }

    if (error.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            error: "INVALID_JSON",
            message: "Invalid JSON request"
        });
    }

    return res.status(500).json({
        success: false,
        error: "INTERNAL_ERROR",
        message: "An unexpected server error occurred"
    });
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
