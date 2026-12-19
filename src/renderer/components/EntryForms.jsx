// The three entry forms: Wheat bought, Production, Empty bags (sell / discard).
// Every check comes from Calc.buildEntry (src/shared/calc.js); the store runs it again on save.
// With `editing` (a saved row) the form is prefilled from it and Save rewrites that row (D-038);
// its date stays fixed (D-040) and the row is left out of the stock and bags-in-hand checks.
import React, { useRef, useState } from 'react';
import { Alert, Button, Group, NumberInput, Paper, SegmentedControl, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { modals } from '@mantine/modals';
import ChangeList from './ChangeList.jsx';
import { IconAlertTriangle, IconCheck, IconDeviceFloppy } from '@tabler/icons-react';
import Calc from '../../shared/calc.js';
import { enterToNext, fmt, kg, rs, today } from '../format.js';

// Form state, live checks and save for one entry type.
function useEntryForm(type, allRows, onSaved, initial = {}, editing = null, onDone = () => {}) {
  const [values, setValues] = useState(() => (editing ? Calc.inputFromRow(editing) : { date: today(), ...initial }));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const firstRef = useRef(null);
  const input = { ...values, type };
  const check = Calc.buildEntry(input, allRows, editing && editing.id);

  const set = (name, v) => setValues((s) => ({ ...s, [name]: v }));
  const field = (name) => ({
    name,
    value: values[name] ?? '',
    // TextInput passes an event, NumberInput passes the value.
    onChange: (v) => set(name, v && v.currentTarget ? v.currentTarget.value : v),
    error: showErrors ? check.errors[name] : undefined,
  });

  async function submit(e, describe) {
    e.preventDefault();
    if (check.error) { setShowErrors(true); return; }
    if (!editing) { await save(input, describe); return; }
    // Editing: show what will change and save only after Yes.
    const changes = Calc.changedFields(editing, check.row);
    if (!changes.length) {
      notifications.show({ color: 'gray', title: 'Nothing changed', message: 'The entry is the same as before.' });
      onDone();
      return;
    }
    modals.openConfirmModal({
      title: 'Save these changes?',
      children: <ChangeList changes={changes} />,
      labels: { confirm: 'Yes, save changes', cancel: 'Go back' },
      onConfirm: () => save(input, describe),
    });
  }

  // On a failed save the entry stays in the form and in `input`; Try again saves the same thing.
  async function save(input, describe) {
    setSaving(true);
    notifications.hide('save-failed');
    try {
      const res = editing ? await window.api.updateEntry(editing.date, editing.id, input) : await window.api.addEntry(input);
      if (!res.ok) {
        notifications.show({
          id: 'save-failed', color: 'red', title: 'Not saved', autoClose: false,
          message: (
            <Stack gap="xs" align="flex-start">
              <Text size="sm">{res.error}</Text>
              <Button size="sm" onClick={() => save(input, describe)}>Try again</Button>
            </Stack>
          ),
        });
        return;
      }
      notifications.show({ color: 'green', icon: <IconCheck size={18} />, title: editing ? 'Changes saved' : 'Saved', message: describe(res.row) });
      if (res.warning) notifications.show({ color: 'yellow', title: 'Note', message: res.warning, autoClose: false });
      if (editing) { await onSaved(); onDone(); return; }
      setValues({ date: values.date, ...initial });
      setShowErrors(false);
      await onSaved();
      if (firstRef.current) firstRef.current.focus();
    } finally {
      setSaving(false);
    }
  }
  return { values, set, field, check, showErrors, submit, saving, firstRef, editing, onDone };
}

// While editing, the date is shown but cannot be changed (D-040).
function DateField({ f }) {
  return f.editing
    ? <TextInput label="Date" type="date" size="md" disabled description="The date of a saved entry cannot be changed" {...f.field('date')} />
    : <TextInput label="Date" type="date" size="md" required {...f.field('date')} />;
}

function SaveButton({ f, disabled, children = 'Save' }) {
  return (
    <Group justify="flex-end" mt="md">
      {f.editing && <Button size="lg" variant="default" onClick={f.onDone}>Cancel</Button>}
      <Button type="submit" size="lg" variant="gradient" loading={f.saving} disabled={disabled} leftSection={<IconDeviceFloppy size={20} />}>{f.editing ? 'Save changes' : children}</Button>
    </Group>
  );
}

// Price as EITHER a rate OR the total; the other one is shown worked out.
function PriceFields({ f, rateField, qty, unit }) {
  const by = f.values.price_by || 'rate';
  const rate = Number(f.values[rateField]) || 0;
  const total = Number(f.values.amount) || 0;
  const worked = by === 'rate'
    ? (qty > 0 && rate > 0 ? `Total: ${rs(Calc.round2(qty * rate))}` : '')
    : (qty > 0 && total > 0 ? `Rate: ${rs(Calc.round2(total / qty))} per ${unit}` : '');
  return (
    <Stack gap={6}>
      <Text size="sm" fw={500}>Price</Text>
      <SegmentedControl
        value={by}
        onChange={(v) => f.set('price_by', v)}
        data={[{ value: 'rate', label: `Rate per ${unit}` }, { value: 'total', label: 'Total price' }]}
        aria-label="Enter price as"
      />
      {by === 'rate'
        ? <NumberInput size="md" aria-label={`Rate (₹ per ${unit})`} placeholder={`₹ per ${unit}`} leftSection="₹" min={0} allowNegative={false} hideControls decimalScale={2} {...f.field(rateField)} />
        : <NumberInput size="md" aria-label="Total price (₹)" placeholder="Total ₹" leftSection="₹" min={0} allowNegative={false} hideControls decimalScale={2} thousandSeparator="," thousandsGroupStyle="lakh" {...f.field('amount')} />}
      <Text size="sm" c="dimmed" data-testid="price-worked">{worked || ' '}</Text>
    </Stack>
  );
}

export function WheatForm({ allRows, onSaved, editing, onDone }) {
  const f = useEntryForm('WHEAT_IN', allRows, onSaved, { price_by: 'rate' }, editing, onDone);
  const describe = (r) => `Wheat bought: ${fmt(r.bags)} bags, ${kg(r.weight_kg)}, ${rs(r.amount)}`;
  return (
    <form onSubmit={(e) => f.submit(e, describe)} onKeyDown={enterToNext} noValidate aria-label="Wheat bought">
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
        <DateField f={f} />
        <NumberInput ref={f.firstRef} label="Bags" size="md" required allowNegative={false} allowDecimal={false} hideControls {...f.field('bags')} />
        <NumberInput label="Weight (kg)" size="md" required min={0} allowNegative={false} hideControls decimalScale={2} thousandSeparator="," thousandsGroupStyle="lakh" {...f.field('weight_kg')} />
        <PriceFields f={f} rateField="rate_per_kg" qty={Number(f.values.weight_kg) || 0} unit="kg" />
        <TextInput label="Supplier (optional)" size="md" {...f.field('party')} />
        <TextInput label="Note (optional)" size="md" {...f.field('note')} />
      </SimpleGrid>
      <SaveButton f={f}>Save wheat bought</SaveButton>
    </form>
  );
}

export function ProductionForm({ allRows, onSaved, editing, onDone }) {
  const f = useEntryForm('PRODUCTION', allRows, onSaved, {}, editing, onDone);
  const t = Calc.productionTotals(f.values);
  const stock = Calc.wheatStock(editing ? allRows.filter((r) => r.id !== editing.id) : allRows);
  const describe = (r) => `Production: ${fmt(r.bags)} bags, ${kg(r.weight_kg)} processed, ${kg(Calc.productionTotals(r).productsKg)} made`;
  const productsError = f.showErrors ? f.check.errors.products : undefined;
  return (
    <form onSubmit={(e) => f.submit(e, describe)} onKeyDown={enterToNext} noValidate aria-label="Production">
      <Text size="sm" c="dimmed" mb="sm">One entry for the day: the wheat processed and the kg made of each product. Wheat in stock{editing ? ' (not counting this entry)' : ''}: {fmt(stock.bags)} bags, {kg(stock.kg)}.</Text>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
        <DateField f={f} />
        <NumberInput ref={f.firstRef} label="Wheat processed (bags)" size="md" required allowNegative={false} allowDecimal={false} hideControls {...f.field('bags')} />
        <NumberInput label="Wheat processed (kg)" size="md" required min={0} allowNegative={false} hideControls decimalScale={2} thousandSeparator="," thousandsGroupStyle="lakh" {...f.field('weight_kg')} />
      </SimpleGrid>
      <Text fw={600} mt="lg" mb={6}>Products made (kg)</Text>
      <SimpleGrid cols={{ base: 2, sm: 5 }} spacing="md">
        {Calc.PRODUCTS.map((p, i) => (
          <NumberInput key={p} label={p} size="md" min={0} allowNegative={false} hideControls decimalScale={2} placeholder="0" {...f.field(Calc.PRODUCT_COLS[i])} />
        ))}
      </SimpleGrid>
      <Paper withBorder radius="md" p="sm" mt="md" bg={productsError ? 'red.0' : 'gray.0'}>
        <Group gap="xl">
          <Text data-testid="live-products">Products total: <b>{kg(t.productsKg)}</b></Text>
          <Text data-testid="live-wastage">Wastage: <b>{kg(t.wastageKg)}</b></Text>
          <Text data-testid="live-yield">Yield: <b>{fmt(t.yieldPct)}%</b></Text>
        </Group>
        {productsError && <Text c="red" size="sm" mt={4} role="alert">{productsError}</Text>}
      </Paper>
      {f.check.warnings.length > 0 && (
        <Alert color="yellow" icon={<IconAlertTriangle size={18} />} mt="md" title="Check the stock">
          {f.check.warnings.map((w) => <div key={w}>{w}</div>)}
          <div>You can still save.</div>
        </Alert>
      )}
      <TextInput label="Note (optional)" size="md" mt="md" {...f.field('note')} />
      <SaveButton f={f}>Save production</SaveButton>
    </form>
  );
}

function SellBags({ allRows, onSaved, inHand, editing, onDone }) {
  const f = useEntryForm('EMPTY_BAGS_SOLD', allRows, onSaved, { price_by: 'rate' }, editing, onDone);
  const describe = (r) => `Sold ${fmt(r.bags)} empty bags for ${rs(r.amount)}`;
  const off = inHand <= 0;
  return (
    <form onSubmit={(e) => f.submit(e, describe)} onKeyDown={enterToNext} noValidate aria-label="Sell bags">
      <fieldset disabled={off} style={{ border: 0, padding: 0, margin: 0 }}>
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
          <DateField f={f} />
          <NumberInput ref={f.firstRef} label="Bags sold" size="md" required allowNegative={false} allowDecimal={false} hideControls {...f.field('bags')} />
          <PriceFields f={f} rateField="rate_per_bag" qty={Number(f.values.bags) || 0} unit="bag" />
          <TextInput label="Buyer (optional)" size="md" {...f.field('party')} />
          <TextInput label="Note (optional)" size="md" {...f.field('note')} />
        </SimpleGrid>
        <SaveButton f={f} disabled={off}>Save bags sold</SaveButton>
      </fieldset>
    </form>
  );
}

function DiscardBags({ allRows, onSaved, inHand, editing, onDone }) {
  const f = useEntryForm('EMPTY_BAGS_DISCARDED', allRows, onSaved, {}, editing, onDone);
  const describe = (r) => `Discarded ${fmt(r.bags)} empty bags`;
  const off = inHand <= 0;
  return (
    <form onSubmit={(e) => f.submit(e, describe)} onKeyDown={enterToNext} noValidate aria-label="Discard bags">
      <fieldset disabled={off} style={{ border: 0, padding: 0, margin: 0 }}>
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
          <DateField f={f} />
          <NumberInput ref={f.firstRef} label="Bags discarded / lost" size="md" required allowNegative={false} allowDecimal={false} hideControls {...f.field('bags')} />
          <TextInput label="Reason (optional)" placeholder="e.g. torn" size="md" {...f.field('note')} />
        </SimpleGrid>
        <SaveButton f={f} disabled={off}>Save bags discarded</SaveButton>
      </fieldset>
    </form>
  );
}

export function EmptyBagsForm({ allRows, onSaved, editing, onDone }) {
  const [picked, setPicked] = useState('sell');
  // While editing, the action is the entry's own (Sell or Discard) and cannot be switched.
  const action = editing ? (editing.type === 'EMPTY_BAGS_SOLD' ? 'sell' : 'discard') : picked;
  const inHand = Calc.bagsInHand(allRows);
  // The bags this entry may use: its own bags count back in while it is edited.
  const usable = editing ? Calc.bagsInHand(allRows.filter((r) => r.id !== editing.id)) : inHand;
  const props = { allRows, onSaved, inHand: usable, editing, onDone };
  return (
    <Stack gap="md">
      <Group justify="space-between" align="center">
        <div>
          <Text fz={30} fw={800} data-testid="bags-in-hand">Bags in hand: {fmt(inHand)}</Text>
          {editing && <Text size="sm" c="dimmed" data-testid="bags-usable">This entry can use up to {fmt(usable)} (its own {fmt(editing.bags)} count back in).</Text>}
        </div>
        <SegmentedControl size="md" value={action} onChange={setPicked} disabled={!!editing} aria-label="Empty bags action"
          data={[{ value: 'sell', label: 'Sell bags' }, { value: 'discard', label: 'Discard / lost' }]} />
      </Group>
      {usable <= 0 && (
        <Alert color="gray" title="No empty bags in hand">
          Empty bags come from Production entries: each wheat bag processed leaves one empty bag. Selling and discarding are off until there are bags in hand.
        </Alert>
      )}
      {action === 'sell' ? <SellBags {...props} /> : <DiscardBags {...props} />}
    </Stack>
  );
}
