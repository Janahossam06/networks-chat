
const express = require("express");
const http = require("http");
const path = require("path");
const {
    addConnection,
    removeConnection
} = require("./connections");

const DbStore = require("./reliability/dbStore");
const createApi = require("./api");

const attachProtocols = require("./protocols");



const metrics = require("./metrics");
const { getMetrics } = metrics;

// Create the Express application.
const app = express();

// Create the HTTP server.
const server = http.createServer(app);
// Initialize the shared SQLite database adapter.
const store = new DbStore();
// Initialize both real-time messaging protocols.

// Initialize both messaging protocols.
const { io, wss, bus } = attachProtocols(server, {
    store: store,
    metrics: metrics
});

// Register authenticated connections from both protocols.
bus.on("connected", ({
    connectionId,
    userId,
    protocol,
    send
}) => {

    addConnection(
        connectionId,
        userId,
        send,
        protocol === "io" ? "socketio" : "websocket"
    );
});

// Remove disconnected clients.
bus.on("disconnected", ({ connectionId }) => {

    removeConnection(connectionId);
});


// Network configuration.
const PORT = 3000;
const HOST = "0.0.0.0";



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

// Retrieve live server monitoring statistics.
app.get("/api/metrics", (req, res) => {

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
