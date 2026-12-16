// Temporary sample monitoring data
const sampleMetrics = {
    activeConnections: 3,
    totalConnections: 12,
    messagesReceived: 45,
    messagesForwarded: 42,
    messagesPerSecond: 0.3,
    disconnections: 4,
    errors: 1,
    duplicateMessages: 0,
    uptimeSeconds: 3600,

    connectedClients: [
        {
            userId: "Ahmed",
            protocol: "Socket.IO",
            connectedAt: "12:00 PM"
        },
        {
            userId: "Sarah",
            protocol: "WebSocket",
            connectedAt: "12:05 PM"
        },
        {
            userId: "Omar",
            protocol: "Socket.IO",
            connectedAt: "12:10 PM"
        }
    ]
};

// Display monitoring statistics on the dashboard
function displayMetrics(metrics) {

    document.getElementById("activeConnections").textContent = metrics.activeConnections;

    document.getElementById("totalConnections").textContent = metrics.totalConnections;

    document.getElementById("messagesReceived").textContent = metrics.messagesReceived;

    document.getElementById("messagesForwarded").textContent = metrics.messagesForwarded;

    document.getElementById("messagesPerSecond").textContent = metrics.messagesPerSecond;

    document.getElementById("disconnections").textContent = metrics.disconnections;

    document.getElementById("errors").textContent = metrics.errors;

    document.getElementById("duplicateMessages").textContent = metrics.duplicateMessages;

    document.getElementById("uptimeSeconds").textContent = metrics.uptimeSeconds + " seconds";
}

// Display connected clients in the table
function displayConnectedClients(clients) {

    const tableBody = document.getElementById("clientsTableBody");

    // Clear the table before adding new clients
    tableBody.innerHTML = "";

    // Check if there are no connected clients
    if (clients.length === 0) {

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.textContent = "No clients connected";
        cell.colSpan = 3;

        row.appendChild(cell);
        tableBody.appendChild(row);

        return;
    }

    // Create a row for each connected client
    clients.forEach(client => {

        const row = document.createElement("tr");

        const userCell = document.createElement("td");
        userCell.textContent = client.userId;

        const protocolCell = document.createElement("td");
        protocolCell.textContent = client.protocol;

        const timeCell = document.createElement("td");
        timeCell.textContent = client.connectedAt;

        row.appendChild(userCell);
        row.appendChild(protocolCell);
        row.appendChild(timeCell);

        tableBody.appendChild(row);
    });
}


// Display the sample monitoring data
displayMetrics(sampleMetrics);

displayConnectedClients(sampleMetrics.connectedClients);

// Temporary sample message latency data
const sampleLatency = [
    120,
    180,
    95,
    210,
    150,
    130,
    175,
    100
];


// Display message latency chart
function displayLatencyChart(latencyData) {

    const chartContainer = document.getElementById("latencyChart");

    chartContainer.innerHTML = "";

    latencyData.forEach((latency, index) => {

        const messageRow = document.createElement("div");

        messageRow.style.marginBottom = "15px";

        const messageLabel = document.createElement("span");

        messageLabel.textContent = "Message " + (index + 1) + ": " + latency + " ms";

        messageLabel.style.display = "block";
        messageLabel.style.marginBottom = "5px";

        const bar = document.createElement("div");

        bar.style.width = (latency / 250 * 100) + "%";
        bar.style.height = "18px";
        bar.style.backgroundColor = "#2563eb";
        bar.style.borderRadius = "5px";

        messageRow.appendChild(messageLabel);
        messageRow.appendChild(bar);

        chartContainer.appendChild(messageRow);
    });
}

// Calculate average message latency
function calculateAverageLatency(latencyData) {

    const total = latencyData.reduce((sum, latency) => sum + latency, 0);

    return (total / latencyData.length).toFixed(2);
}


// Display sample latency chart
displayLatencyChart(sampleLatency);

// Display average message latency
const averageLatency = calculateAverageLatency(sampleLatency);

document.getElementById("averageLatency").textContent =
    averageLatency + " ms";


