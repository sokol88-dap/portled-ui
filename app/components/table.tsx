import type { ReactNode } from "react";

import styles from "./table.module.css";

/** A cell for each column. `null` is an empty one. */
interface Row {
  id: string;
  cells: readonly ReactNode[];
}

/** Rows that belong together, with a row of their own above them: its name, and a cell for each further column. */
interface RowGroup extends Row {
  name: ReactNode;
  rows: readonly Row[];
}

type TableProps = {
  caption: ReactNode;
  /** The first column names the row. A label is a short text of ours: unlike a cell, it doesn't break a long word. */
  columns: readonly { label: string; number?: boolean }[];
} & (
  | { rows: readonly Row[]; groups?: undefined }
  | { groups: readonly RowGroup[]; rows?: undefined }
);

/** On a narrow screen each row becomes a block, and each cell a line with the label of its column. */
export function Table({ caption, columns, rows, groups }: TableProps) {
  const className = (column: number) =>
    columns[column]?.number ? styles.number : undefined;
  /** Those after the first. */
  const further = (cells: readonly ReactNode[]) =>
    cells.map((cell, i) => {
      const label = columns[i + 1]?.label;
      return cell === null ? (
        <td key={label} />
      ) : (
        <td key={label} className={className(i + 1)} data-label={label}>
          <div>{cell}</div>
        </td>
      );
    });
  const body = (of: readonly Row[]) =>
    of.map(({ id, cells: [name, ...cells] }) => (
      <tr key={id}>
        <th scope="row">{name}</th>
        {further(cells)}
      </tr>
    ));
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
      {groups ? (
        groups.map(({ id, name, cells, rows }) => (
          <tbody key={id}>
            <tr className={styles.group}>
              <th scope="rowgroup">{name}</th>
              {further(cells)}
            </tr>
            {body(rows)}
          </tbody>
        ))
      ) : (
        <tbody>{body(rows)}</tbody>
      )}
    </table>
  );
}
