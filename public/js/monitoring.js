
// Display monitoring statistics on the dashboard
function displayMetrics(metrics) {

    document.getElementById("activeConnections").textContent =
        metrics.activeConnections;

    document.getElementById("totalConnections").textContent =
        metrics.totalConnections;

    document.getElementById("messagesReceived").textContent =
        metrics.messagesReceived;

    document.getElementById("messagesForwarded").textContent =
        metrics.messagesForwarded;

    document.getElementById("messagesPerSecond").textContent =
        metrics.messagesPerSecond;

    document.getElementById("disconnections").textContent =
        metrics.disconnections;

    document.getElementById("errors").textContent =
        metrics.errors;

    document.getElementById("duplicateMessages").textContent =
        metrics.duplicateMessages;

    document.getElementById("uptimeSeconds").textContent =
        metrics.uptimeSeconds + " seconds";

        // Display the average delivery ACK time.
document.getElementById("averageLatency").textContent =
    (metrics.averageDeliveryAckTime || 0) + " ms";

// Display the latest real delivery ACK measurements.
displayLatencyChart(metrics.deliveryAckTimes || []);
}

// Display connected clients in the table
function displayConnectedClients(clients) {

    const tableBody = document.getElementById("clientsTableBody");

    tableBody.innerHTML = "";

    if (!clients || clients.length === 0) {

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.textContent = "No clients connected";
        cell.colSpan = 3;

        row.appendChild(cell);
        tableBody.appendChild(row);

        return;
    }

    clients.forEach(client => {

        const row = document.createElement("tr");

        const userCell = document.createElement("td");
        userCell.textContent = client.userId;

        const protocolCell = document.createElement("td");
        protocolCell.textContent = client.protocol;

        const timeCell = document.createElement("td");
        timeCell.textContent =
            new Date(client.connectedAt).toLocaleTimeString();

        row.appendChild(userCell);
        row.appendChild(protocolCell);
        row.appendChild(timeCell);

        tableBody.appendChild(row);
    });
}

// Fetch real monitoring data from the backend
async function loadMonitoringData() {

    try {

        const response = await fetch("/api/metrics", {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("Failed to fetch monitoring data");
        }

        const metrics = await response.json();

        displayMetrics(metrics);
        displayConnectedClients(metrics.connectedClients);

    } catch (error) {

        console.error("Monitoring API error:", error);

    }
}

// Refresh monitoring data every 2 seconds
loadMonitoringData();
setInterval(loadMonitoringData, 2000);



function displayLatencyChart(latencyData) {

    const chartContainer = document.getElementById("latencyChart");

    chartContainer.innerHTML = "";

    // Show a message when no real measurements exist yet.
if (!latencyData || latencyData.length === 0) {
    chartContainer.textContent =
        "No delivery ACK measurements yet.";
    return;
}

    latencyData.forEach((latency, index) => {

        const messageRow = document.createElement("div");

        messageRow.style.marginBottom = "15px";

        const messageLabel = document.createElement("span");

        messageLabel.textContent =
            "Message " + (index + 1) + ": " + latency + " ms";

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

function calculateAverageLatency(latencyData) {

    const total = latencyData.reduce(
        (sum, latency) => sum + latency, 0
    );

    return (total / latencyData.length).toFixed(2);
}

