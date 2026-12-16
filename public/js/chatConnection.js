// Connects the chat page to the real-time protocols (Socket.IO or custom WebSocket).
// Reads the values saved by login.js and exposes window.chat.
// UI code can listen for the events below instead of editing this file:
//   document.addEventListener('chat:message',  (e) => e.detail)            // incoming message
//   document.addEventListener('chat:status',   (e) => e.detail)            // { id, status }
//   document.addEventListener('chat:presence', (e) => e.detail)            // { userId, status }
// Send with: window.chat.sendChat(recipientId, text)   (add 'group' as 3rd argument for groups)
(function () {
  const token = sessionStorage.getItem('token');
  const userId = sessionStorage.getItem('userId');
  const protocol = sessionStorage.getItem('protocol');
  if (!token || !userId) { location.href = 'index.html'; return; }

  const Client = protocol === 'socketio' ? ReliableSocketIOClient : ReliableWsClient;
  const url = protocol === 'socketio' ? location.origin : `ws://${location.host}/ws`;
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

  window.chat = new Client({
    url, token, userId,
    onMessage:  (m) => { console.log('RECEIVED', m.id, m.senderId, m.content); emit('chat:message', m); },
    onStatus:   (id, status) => { console.log('STATUS', id, status); emit('chat:status', { id, status }); },
    onPresence: (u, status) => { console.log('PRESENCE', u, status); emit('chat:presence', { userId: u, status }); },
  });
   const select = document.querySelector('select');
  if (select) select.value = protocol;
})();