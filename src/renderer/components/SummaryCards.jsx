// Summary cards for a set of rows (today, or one month). Stock and bags in hand are running
// totals over all rows up to `upto`. All six cards look the same (D-045): white, thin border,
// dimmed title, light indigo icon, dark value. Red only for negative stock.
import React from 'react';
import { Badge, Group, Paper, SimpleGrid, Text, ThemeIcon } from '@mantine/core';
import { IconBuildingFactory2, IconPackage, IconPaperBag, IconShoppingCart, IconTrash, IconBuildingWarehouse } from '@tabler/icons-react';
import Calc from '../../shared/calc.js';
import { fmt, kg, rs } from '../format.js';

function Card({ icon: Icon, title, value, valueColor, children, testId }) {
  return (
    <Paper withBorder radius="md" p="xs" px="sm" shadow="xs" data-testid={testId}>
      <Group justify="space-between" align="center" wrap="nowrap" gap={6}>
        <Text size="xs" c="dimmed" fw={600} tt="uppercase" lh={1.2}>{title}</Text>
        <ThemeIcon variant="light" size="sm" radius="sm"><Icon size={14} /></ThemeIcon>
      </Group>
      <Text fz={18} fw={700} mt={2} lh={1.2} c={valueColor || 'dark.7'}>{value}</Text>
      <div className="card-detail">{children}</div>
    </Paper>
  );
}

export default function SummaryCards({ rows, allRows, upto }) {
  const s = Calc.summarize(rows);
  const stock = Calc.wheatStock(allRows, upto);
  const inHand = Calc.bagsInHand(allRows, upto);
  return (
    <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="xs">
      <Card icon={IconShoppingCart} title="Wheat bought" value={`${fmt(s.wheatIn.bags)} bags`} testId="card-wheat-bought">
        <Text size="xs">{kg(s.wheatIn.kg)} · <b>{rs(s.wheatIn.amount)}</b></Text>
      </Card>
      <Card icon={IconBuildingFactory2} title="Wheat processed" value={`${fmt(s.processed.bags)} bags`} testId="card-processed">
        <Text size="xs">{kg(s.processed.kg)}</Text>
      </Card>
      <Card icon={IconPackage} title="Products made" value={kg(s.produced.totalKg)} testId="card-products">
        <Group gap={4} mt={2}>
          {Calc.PRODUCTS.map((p) => (
            <Badge key={p} variant="light" color={s.produced.byProduct[p] ? 'indigo' : 'gray'} tt="none" size="xs">
              {p} {fmt(s.produced.byProduct[p])}
            </Badge>
          ))}
        </Group>
      </Card>
      <Card icon={IconTrash} title="Wastage" value={kg(s.wastageKg)} testId="card-wastage">
        <Text size="xs">Yield {fmt(s.yieldPct)}% (processed − products)</Text>
      </Card>
      <Card icon={IconPaperBag} title="Empty bags in hand" value={fmt(inHand)} testId="card-bags">
        <Text size="xs">Sold {fmt(s.emptyBagsSold.bags)} ({rs(s.emptyBagsSold.amount)}) · discarded {fmt(s.emptyBagsDiscarded.bags)}</Text>
      </Card>
      <Card icon={IconBuildingWarehouse} valueColor={stock.kg < 0 || stock.bags < 0 ? 'red' : undefined} title="Wheat stock in hand" value={`${fmt(stock.bags)} bags`} testId="card-stock">
        <Text size="xs">{kg(stock.kg)} (all bought − all processed)</Text>
      </Card>
    </SimpleGrid>
  );
}
