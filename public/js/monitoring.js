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