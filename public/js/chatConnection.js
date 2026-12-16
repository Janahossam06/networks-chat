// Validate the logged-in user's session.
(function () {
    const token = sessionStorage.getItem('authToken');
    const currentUser = JSON.parse(
        sessionStorage.getItem('currentUser') || 'null'
    );
    const userId = currentUser ? currentUser.userId : null;

    if (!token || !userId) {
        location.href = 'index.html';
        return;
    }
})();