import type { ReactNode } from "react";

import styles from "./table.module.css";

interface TableProps {
  caption: ReactNode;
  /** The first column names the row. A label is a short text of ours: unlike a cell, it doesn't break a long word. */
  columns: readonly { label: string; number?: boolean }[];
  /** A cell for each column. */
  rows: readonly { id: string; cells: readonly ReactNode[] }[];
}

/** On a narrow screen each row becomes a block, and each cell a line with the label of its column. */
export function Table({ caption, columns, rows }: TableProps) {
  const className = (column: number) =>
    columns[column]?.number ? styles.number : undefined;
  return (
    <table className={styles.table}>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map(({ label }, column) => (
            <th key={label} scope="col" className={className(column)}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, cells: [name, ...cells] }) => (
          <tr key={id}>
            <th scope="row">{name}</th>
            {cells.map((cell, i) => (
              <td
                key={columns[i + 1]?.label}
                className={className(i + 1)}
                data-label={columns[i + 1]?.label}
              >
                <div>{cell}</div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
