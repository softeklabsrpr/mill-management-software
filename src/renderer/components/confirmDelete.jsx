// Delete one entry after asking first (used by the Entries and History grids).
// A failed delete offers Try again; a done one can be undone from the header.
import React from 'react';
import { Button, Stack, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import Calc from '../../shared/calc.js';
import { fmt, kg } from '../format.js';

export default function confirmDelete(r, refresh) {
  const what = [Calc.typeLabel(r.type), r.bags && fmt(r.bags) + ' bags', r.weight_kg && kg(r.weight_kg)].filter(Boolean).join(', ');
  const run = async () => {
    notifications.hide('delete-failed');
    const res = await window.api.deleteEntry(r.date, r.id);
    if (res.ok) notifications.show({ color: 'gray', title: 'Deleted', message: `${r.date} · ${what}. Press Undo at the top to bring it back.` });
    else {
      notifications.show({
        id: 'delete-failed', color: 'red', title: 'Not deleted', autoClose: false,
        message: <Stack gap="xs" align="flex-start"><Text size="sm">{res.error}</Text><Button size="sm" onClick={run}>Try again</Button></Stack>,
      });
    }
    await refresh();
  };
  modals.openConfirmModal({
    title: 'Delete this entry?',
    children: <Text size="sm">{r.date} · {what}{r.note ? ` · ${r.note}` : ''}<br />A backup is kept, and you can press Undo afterwards.</Text>,
    labels: { confirm: 'Delete', cancel: 'Keep it' },
    confirmProps: { color: 'red' },
    onConfirm: run,
  });
}
