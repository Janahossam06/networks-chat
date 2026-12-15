const loginForm = document.getElementById('loginForm');
if (loginForm) {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();                       // stops the GET submit
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const protocol = document.getElementById('protocol').value;
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) { alert(data.message || 'Login failed'); return; }
      sessionStorage.setItem('token', data.token);
      sessionStorage.setItem('userId', String(data.user.userId));
      sessionStorage.setItem('username', data.user.username || '');
      sessionStorage.setItem('protocol', protocol);
      location.href = 'chat.html';
    } catch (err) {
      console.error(err);
      alert('Cannot reach the server');
    }
  });
}