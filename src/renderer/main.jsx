// Entry point. The screens talk to the data folder only through window.api (fs-api.js).
import React from 'react';
import { createRoot } from 'react-dom/client';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/dates/styles.css';
import './styles.css';
import './fs-api.js';
import Root from './Root.jsx';
import { initPWA } from './pwa.jsx';

createRoot(document.getElementById('root')).render(<Root />);
initPWA();
