// Providers around the app (theme, toasts, confirm dialogs). Tests render this too.
import React from 'react';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { ModalsProvider } from '@mantine/modals';
import App from './App.jsx';
import { theme } from './theme.js';

export default function Root() {
  return (
    <MantineProvider theme={theme} defaultColorScheme="light">
      <Notifications position="bottom-right" autoClose={3500} />
      <ModalsProvider>
        <App />
      </ModalsProvider>
    </MantineProvider>
  );
}
