// Top navigation (Entries, History, Settings), the Undo button, and the data loaded from window.api.
// Until a folder is open, the start screen asks for one (first visit) or for one click to continue.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Center, Container, Group, Loader, Paper, Stack, Tabs, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowBackUp, IconClipboardList, IconFolderOpen, IconHistory, IconPlayerPlay, IconSettings, IconWheat } from '@tabler/icons-react';
import EntriesPage from './pages/EntriesPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

export const APP_NAME = 'Mill Management Software';
// eslint-disable-next-line no-undef
const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

function Header({ children }) {
  return (
    <Box className="app-header" px="lg" py="sm">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <IconWheat size={30} color="var(--mantine-color-indigo-7)" aria-hidden />
          <div>
            <Group gap={6} align="baseline"><Title order={3} lh={1.1}>{APP_NAME}</Title><Text size="xs" c="dimmed" data-testid="app-version">v{VERSION}</Text></Group>
            <Text size="xs" c="dimmed">Daily mill register</Text>
          </div>
        </Group>
        {children}
      </Group>
    </Box>
  );
}

// First visit: Open folder. Later visits: Continue (the browser asks once to allow editing files).
function StartScreen({ status, onReady }) {
  const [error, setError] = useState(null);
  async function run(fn) {
    setError(null);
    const res = await fn();
    if (res.ok) onReady();
    else if (!res.canceled) setError(res.error);
  }
  return (
    <Center mih="70vh" p="lg">
      <Paper withBorder radius="md" p="xl" shadow="sm" maw={620} w="100%">
        <Stack gap="md">
          <Title order={2}>Welcome</Title>
          {status.state === 'unsupported' ? (
            <Alert color="red" title="This browser cannot open a folder">
              Please open this page in <b>Google Chrome</b> or <b>Microsoft Edge</b> on a computer. Your register is kept as CSV
              files in a folder on your computer, and only those browsers can save to it.
            </Alert>
          ) : status.state === 'prompt' ? (
            <>
              <Text size="lg">Your register is in the folder <b>{status.name}</b>.</Text>
              <Text c="dimmed">Press Continue. If the browser asks, choose <b>Allow</b> (or "Allow on every visit").</Text>
              <Button size="xl" leftSection={<IconPlayerPlay size={22} />} onClick={() => run(window.api.resume)}>Continue with {status.name}</Button>
              <Button variant="default" size="md" leftSection={<IconFolderOpen size={18} />} onClick={() => run(window.api.openFolder)}>Open a different folder</Button>
            </>
          ) : (
            <>
              <Text size="lg">Choose the folder where your register is kept.</Text>
              <Text c="dimmed">
                Pick an empty folder to start a new register (for example <b>Documents\Mill data</b>), or the folder that
                already has your month files (2026-12.csv …). You do this only once; next time the app opens it with one click.
              </Text>
              <Button size="xl" leftSection={<IconFolderOpen size={22} />} onClick={() => run(window.api.openFolder)}>Open folder</Button>
            </>
          )}
          {error && <Alert color="red">{error}</Alert>}
        </Stack>
      </Paper>
    </Center>
  );
}

export default function App() {
  const [status, setStatus] = useState(null);
  const [data, setData] = useState({ dataDir: '', months: [], rows: [] });
  const [page, setPage] = useState('entries');
  // The saved row being edited (D-038), or null. Its form is on the Entries page.
  const [editing, setEditing] = useState(null);
  const editFromHistory = useCallback((r) => { setEditing(r); setPage('entries'); }, []);

  const refresh = useCallback(async () => {
    setData(await window.api.load());
  }, []);
  const check = useCallback(async () => {
    const s = await window.api.status();
    setStatus(s);
    if (s.state === 'ready') await refresh();
  }, [refresh]);
  useEffect(() => { check(); }, [check]);

  async function undo() {
    const res = await window.api.undo();
    if (res.ok && res.label) notifications.show({ color: 'gray', title: 'Undone', message: `Undid: ${res.label}` });
    else if (!res.ok) notifications.show({ color: 'red', title: 'Could not undo', message: res.error, autoClose: false });
    setEditing(null);
    await refresh();
  }

  if (!status) return <Center mih="60vh"><Loader /></Center>;
  if (status.state !== 'ready') return <><Header /><StartScreen status={status} onReady={check} /></>;

  return (
    <Tabs value={page} onChange={setPage} keepMounted={false} variant="pills" radius="md">
      <Header>
        <Group gap="md" wrap="nowrap">
          <Button variant="default" leftSection={<IconArrowBackUp size={18} />} disabled={!data.undo} onClick={undo}
            title={data.undo ? `Undo: ${data.undo}` : 'Nothing to undo'}>
            Undo
          </Button>
          <Tabs.List>
            <Tabs.Tab value="entries" leftSection={<IconClipboardList size={18} />}>Entries</Tabs.Tab>
            <Tabs.Tab value="history" leftSection={<IconHistory size={18} />}>History</Tabs.Tab>
            <Tabs.Tab value="settings" leftSection={<IconSettings size={18} />}>Settings</Tabs.Tab>
          </Tabs.List>
        </Group>
      </Header>

      <Container size="xl" py="lg">
        {data.error && <Alert color="red" title="Problem with the data folder" mb="md">{data.error}</Alert>}
        <Tabs.Panel value="entries"><EntriesPage rows={data.rows} refresh={refresh} editing={editing} setEditing={setEditing} /></Tabs.Panel>
        <Tabs.Panel value="history"><HistoryPage rows={data.rows} months={data.months} refresh={refresh} onEdit={editFromHistory} /></Tabs.Panel>
        <Tabs.Panel value="settings"><SettingsPage dataDir={data.dataDir} rows={data.rows} refresh={refresh} /></Tabs.Panel>
      </Container>
    </Tabs>
  );
}
