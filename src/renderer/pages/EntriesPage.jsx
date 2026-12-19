// Entries (default page): today's cards, the entry tabs, and the table of this and last month.
// The entry tabs are stacked on the left of the form (D-042); on a narrow window they go across.
// Edit on a grid row (here or on History) opens that entry in its own tab, prefilled (D-038).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Group, Paper, Stack, Tabs, Text, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconBuildingFactory2, IconPaperBag, IconPencil, IconShoppingCart } from '@tabler/icons-react';
import Calc from '../../shared/calc.js';
import { today } from '../format.js';
import SummaryCards from '../components/SummaryCards.jsx';
import EntriesGrid from '../components/EntriesGrid.jsx';
import confirmDelete from '../components/confirmDelete.jsx';
import { EmptyBagsForm, ProductionForm, WheatForm } from '../components/EntryForms.jsx';

const BAG_TYPES = ['EMPTY_BAGS_SOLD', 'EMPTY_BAGS_DISCARDED'];
const TAB_OF = { WHEAT_IN: 'wheat', PRODUCTION: 'production', EMPTY_BAGS_SOLD: 'bags', EMPTY_BAGS_DISCARDED: 'bags' };

export default function EntriesPage({ rows, refresh, editing, setEditing }) {
  const t = today();
  const [tab, setTab] = useState('wheat');
  const formBox = useRef(null);
  const narrow = useMediaQuery('(max-width: 48em)');
  const todays = useMemo(() => rows.filter((r) => r.date === t), [rows, t]);
  const recent = useMemo(() => {
    const thisMonth = Calc.monthOf(t), lastMonth = Calc.prevMonth(thisMonth);
    return rows.filter((r) => r.date.startsWith(thisMonth) || r.date.startsWith(lastMonth));
  }, [rows, t]);

  const onDelete = useCallback((r) => confirmDelete(r, refresh), [refresh]);
  const onEdit = useCallback((r) => setEditing(r), [setEditing]);
  const stopEditing = useCallback(() => setEditing(null), [setEditing]);
  // Bring the form being edited into view (the grid is below it).
  // After Save or Cancel the same tab stays open, with an empty form.
  useEffect(() => {
    if (!editing) return;
    setTab(TAB_OF[editing.type]);
    if (formBox.current) formBox.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [editing]);

  const activeTab = editing ? TAB_OF[editing.type] : tab;
  // Only the form of the edited entry's type gets it. The key makes the form start fresh when
  // editing starts or ends, so Cancel puts back an empty form and the saved row is untouched.
  const formProps = (types) => {
    const e = editing && types.includes(editing.type) ? editing : null;
    return { allRows: rows, onSaved: refresh, editing: e, onDone: stopEditing };
  };
  const formKey = (types) => (editing && types.includes(editing.type) ? 'edit-' + editing.id : 'new');
  const tabOff = (v) => !!editing && activeTab !== v;

  return (
    <Stack gap="lg">
      <div>
        <Group gap="xs" mb="sm" align="baseline">
          <Title order={2}>Today</Title>
          <Text c="dimmed">{t}</Text>
        </Group>
        <SummaryCards rows={todays} allRows={rows} upto={t} />
      </div>

      <Paper withBorder radius="md" p="lg" shadow="xs" ref={formBox} className={editing ? 'editing-box' : undefined}>
        {editing && (
          <Alert variant="light" icon={<IconPencil size={20} />} mb="md" className="editing-banner" data-testid="editing-banner"
            title={`Editing entry from ${editing.date}`}>
            <Group justify="space-between" align="center">
              <Text size="sm">Change what is wrong and press Save changes. The date stays the same.</Text>
              <Button variant="default" onClick={stopEditing}>Cancel</Button>
            </Group>
          </Alert>
        )}
        <Tabs value={activeTab} onChange={(v) => v && setTab(v)} variant="pills" className="entry-tabs"
          orientation={narrow ? 'horizontal' : 'vertical'}>
          <Tabs.List mb={narrow ? 'lg' : 0} aria-label="New entry">
            <Tabs.Tab value="wheat" disabled={tabOff('wheat')} leftSection={<IconShoppingCart size={22} />}>Wheat bought</Tabs.Tab>
            <Tabs.Tab value="production" disabled={tabOff('production')} leftSection={<IconBuildingFactory2 size={22} />}>Production</Tabs.Tab>
            <Tabs.Tab value="bags" disabled={tabOff('bags')} leftSection={<IconPaperBag size={22} />}>Empty bags</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="wheat"><WheatForm key={formKey(['WHEAT_IN'])} {...formProps(['WHEAT_IN'])} /></Tabs.Panel>
          <Tabs.Panel value="production"><ProductionForm key={formKey(['PRODUCTION'])} {...formProps(['PRODUCTION'])} /></Tabs.Panel>
          <Tabs.Panel value="bags"><EmptyBagsForm key={formKey(BAG_TYPES)} {...formProps(BAG_TYPES)} /></Tabs.Panel>
        </Tabs>
      </Paper>

      <div>
        <Group justify="space-between" mb="sm">
          <Title order={3}>This month and last month</Title>
          <Text c="dimmed" size="sm">Newest first · click a column name to sort</Text>
        </Group>
        <EntriesGrid rows={recent} onDelete={onDelete} onEdit={onEdit} />
      </div>
    </Stack>
  );
}
