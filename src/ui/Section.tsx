import React from 'react';
import { Box, Text } from 'ink';
import { MUTED } from '../format.js';

export const BORDER = '#5f5f5f';

interface Props {
  title: string;
  /** Shown gray after the title, e.g. the period. */
  tag?: string;
  /** Shown gray at the right end of the top border. */
  note?: string;
  noteColor?: string;
  width: number;
  /** Outer height including both borders; omit to fit the content. */
  height?: number;
  children: React.ReactNode;
}

/** A rounded frame with its title set into the top border, like btop's boxes. */
export function Section({ title, tag, note, noteColor = MUTED, width, height, children }: Props) {
  const head = title.length + (tag ? 3 + tag.length : 0);
  // "╭─ " + head + " " + dashes + " note " + "─╮"
  const room = width - 3 - head - 1 - 2;
  const shown = note && room - note.length - 2 >= 1 ? note : '';
  const dashes = Math.max(1, room - (shown ? shown.length + 2 : 0));
  return (
    <Box flexDirection="column" width={width} height={height} flexShrink={0}>
      <Text wrap="truncate-end">
        <Text color={BORDER}>╭─ </Text>
        <Text bold>{title}</Text>
        {tag && <Text color={MUTED}> · {tag}</Text>}
        <Text color={BORDER}> {'─'.repeat(dashes)}</Text>
        {shown && <Text color={noteColor}> {shown} </Text>}
        <Text color={BORDER}>─╮</Text>
      </Text>
      <Box
        flexDirection="column"
        flexGrow={1}
        borderStyle="round"
        borderTop={false}
        borderColor={BORDER}
        paddingX={1}
      >
        {children}
      </Box>
    </Box>
  );
}
