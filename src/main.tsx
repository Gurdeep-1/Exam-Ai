import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  console.error('[FATAL] Root element not found');
  document.body.innerHTML = '<div style="padding:20px; color:red; font-family:sans-serif;"><h1>ERROR: Root element not found</h1><p>The #root div does not exist in the HTML.</p></div>';
} else {
  try {
    console.log('[App] Mounting React application...');
    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
    console.log('[App] React mounted successfully');
  } catch (err) {
    console.error('[FATAL] React render error:', err);
    rootElement.innerHTML = `<div style="padding:20px; color:red; font-family:sans-serif;"><h1>ERROR: Failed to render app</h1><p>${String(err)}</p></div>`;
  }
}
