// "What will change" in an edit: one row per field, before -> after.
import React from 'react';
import { Table, Text } from '@mantine/core';

export default function ChangeList({ changes }) {
  return (
    <Table withTableBorder data-testid="change-list">
      <Table.Thead>
        <Table.Tr><Table.Th>What</Table.Th><Table.Th>Before</Table.Th><Table.Th>After</Table.Th></Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {changes.map((c) => (
          <Table.Tr key={c.col}>
            <Table.Td>{c.label}</Table.Td>
            <Table.Td><Text size="sm" c="dimmed" td="line-through">{c.before || '–'}</Text></Table.Td>
            <Table.Td><Text size="sm" fw={600}>{c.after || '–'}</Text></Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}
