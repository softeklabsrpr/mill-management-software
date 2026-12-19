// Settings: the data folder (Change folder), the backups (Restore) and the change log.
// Every restore backs up the month first and can be undone, so nothing here loses data.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Button, Code, Group, Paper, ScrollArea, Stack, Table, Text, Title } from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { IconFolderSymlink, IconHistory, IconRestore } from '@tabler/icons-react';
import dayjs from 'dayjs';

const when = (t) => dayjs(t).format('D MMM YYYY, HH:mm:ss');
const ACTION = { add: 'Added', edit: 'Edited', delete: 'Deleted', undo: 'Undo', restore: 'Restored' };
const LOG_PAGE = 100;

export default function SettingsPage({ dataDir, rows, refresh }) {
  const [msg, setMsg] = useState(null);
  const [backups, setBackups] = useState([]);
  const [log, setLog] = useState([]);
  const [logShown, setLogShown] = useState(LOG_PAGE);

  const loadLists = useCallback(async () => {
    const [b, l] = await Promise.all([window.api.listBackups(), window.api.readLog()]);
    setBackups(b.ok ? b.backups : []);
    setLog(l.ok ? l.log : []);
    if (!b.ok || !l.ok) setMsg({ color: 'red', text: (b.ok ? l : b).error });
  }, []);
  // Reload after every change (rows change) so new backups and log lines show.
  useEffect(() => { loadLists(); }, [loadLists, rows]);

  async function changeFolder() {
    const res = await window.api.openFolder();
    if (res.canceled) return;
    setMsg(res.ok ? { color: 'indigo', text: `Now using the folder "${res.dataDir}". ${res.copied} month file(s) copied there.` } : { color: 'red', text: res.error });
    await refresh();
  }

  function restore(b) {
    modals.openConfirmModal({
      title: `Put back ${b.month}?`,
      children: (
        <Text size="sm">
          The month {b.month} will be as it was on {when(b.time)} ({b.label.toLowerCase()}, {b.rows} entries).
          The month as it is now is backed up first, and you can press Undo afterwards.
        </Text>
      ),
      labels: { confirm: 'Yes, put it back', cancel: 'Keep it as it is' },
      onConfirm: async () => {
        const res = await window.api.restoreBackup(b.name);
        if (res.ok) notifications.show({ color: 'green', title: 'Restored', message: `${b.month} is back as it was on ${when(b.time)}.` });
        else notifications.show({ color: 'red', title: 'Not restored', message: res.error, autoClose: false });
        await refresh();
      },
    });
  }
  const backupByName = new Map(backups.map((b) => [b.name, b]));

  return (
    <Stack gap="lg" maw={1100}>
      <Paper withBorder radius="md" p="lg" shadow="xs">
        <Stack>
          <Title order={3}>Data folder</Title>
          <Text size="sm" c="dimmed">
            Your register is kept in this folder on this computer: one CSV file per month (they open in Excel),
            a <b>backups</b> folder and <b>log.csv</b> (the change log). Nothing is sent to the internet.
          </Text>
          <Code block data-testid="data-dir">{dataDir}</Code>
          <Group>
            <Button size="md" leftSection={<IconFolderSymlink size={18} />} onClick={changeFolder}>Change folder</Button>
          </Group>
          <Text size="xs" c="dimmed">Change folder: pick another folder (for example a USB drive or a OneDrive folder). Month files are copied there; files already there are never overwritten.</Text>
          {msg && <Alert color={msg.color} withCloseButton onClose={() => setMsg(null)}>{msg.text}</Alert>}
        </Stack>
      </Paper>

      <Paper withBorder radius="md" p="lg" shadow="xs">
        <Stack>
          <Group gap="xs"><IconRestore size={22} /><Title order={3}>Backups</Title></Group>
          <Text size="sm" c="dimmed">Before every change, the month file is copied into the backups folder. The newest 30 are kept. Restore puts a month back as it was.</Text>
          {!backups.length ? <Text c="dimmed">No backups yet. One is made with your first entry.</Text> : (
            <ScrollArea.Autosize mah={360}>
              <Table striped highlightOnHover data-testid="backups">
                <Table.Thead><Table.Tr><Table.Th>When</Table.Th><Table.Th>Month</Table.Th><Table.Th>Made</Table.Th><Table.Th ta="right">Entries</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {backups.map((b) => (
                    <Table.Tr key={b.name}>
                      <Table.Td>{when(b.time)}</Table.Td>
                      <Table.Td>{b.month}</Table.Td>
                      <Table.Td>{b.label}</Table.Td>
                      <Table.Td ta="right">{b.rows}</Table.Td>
                      <Table.Td ta="right"><Button size="xs" variant="light" onClick={() => restore(b)}>Restore</Button></Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea.Autosize>
          )}
        </Stack>
      </Paper>

      <Paper withBorder radius="md" p="lg" shadow="xs">
        <Stack>
          <Group gap="xs"><IconHistory size={22} /><Title order={3}>Change log</Title></Group>
          <Text size="sm" c="dimmed">Every add, edit, delete, undo and restore, newest first. If something looks wrong, find the change here and press Put back to undo it from its backup.</Text>
          {!log.length ? <Text c="dimmed">No changes yet.</Text> : (
            <Table striped data-testid="change-log" verticalSpacing="xs">
              <Table.Thead><Table.Tr><Table.Th>When</Table.Th><Table.Th>Action</Table.Th><Table.Th>Entry</Table.Th><Table.Th>What changed</Table.Th><Table.Th /></Table.Tr></Table.Thead>
              <Table.Tbody>
                {log.slice(0, logShown).map((l, i) => {
                  const b = backupByName.get(l.backup);
                  return (
                    <Table.Tr key={i}>
                      <Table.Td style={{ whiteSpace: 'nowrap' }}>{when(l.time)}</Table.Td>
                      <Table.Td><Badge variant="light" color="gray">{ACTION[l.action] || l.action}</Badge></Table.Td>
                      <Table.Td style={{ whiteSpace: 'nowrap' }}>{l.entry_date} {l.type && `· ${l.type}`}</Table.Td>
                      <Table.Td>
                        <Text size="sm">{l.what}</Text>
                        {l.action !== 'add' && l.before && l.what !== 'Entry deleted' && <Text size="xs" c="dimmed">Before: {l.before}</Text>}
                        {l.what === 'Entry deleted' && <Text size="xs" c="dimmed">{l.before}</Text>}
                        {l.what === 'Entry added' && <Text size="xs" c="dimmed">{l.after}</Text>}
                      </Table.Td>
                      <Table.Td ta="right">
                        {b ? <Button size="xs" variant="light" onClick={() => restore(b)}>Put back</Button>
                          : <Text size="xs" c="dimmed">backup removed</Text>}
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          )}
          {log.length > logShown && <Button variant="default" onClick={() => setLogShown((n) => n + LOG_PAGE)}>Show older changes</Button>}
        </Stack>
      </Paper>
    </Stack>
  );
}
