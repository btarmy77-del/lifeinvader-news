import type { ParsedBlock } from './analyzer.js';

export interface DocumentChunk {
  chunkIndex: number;
  blocks: ParsedBlock[];
  wordCount: number;
  previousContext: string;
}

const DEFAULT_MAX_WORDS_PER_CHUNK = 900;

export function planDocumentChunks(
  blocks: ParsedBlock[],
  maxWordsPerChunk = DEFAULT_MAX_WORDS_PER_CHUNK
): DocumentChunk[] {
  if (blocks.length === 0) return [];

  const chunks: DocumentChunk[] = [];
  let currentBlocks: ParsedBlock[] = [];
  let currentWords = 0;

  for (const block of blocks) {
    const blockWords = block.content.split(/\s+/).filter(Boolean).length;

    if (
      currentBlocks.length > 0 &&
      currentWords + blockWords > maxWordsPerChunk
    ) {
      chunks.push({
        chunkIndex: chunks.length,
        blocks: currentBlocks,
        wordCount: currentWords,
        previousContext:
          chunks.length === 0
            ? ''
            : chunks[chunks.length - 1].blocks
                .slice(-2)
                .map((b) => b.content)
                .join(' ')
                .slice(-320),
      });

      currentBlocks = [block];
      currentWords = blockWords;
    } else {
      currentBlocks.push(block);
      currentWords += blockWords;
    }
  }

  if (currentBlocks.length > 0) {
    chunks.push({
      chunkIndex: chunks.length,
      blocks: currentBlocks,
      wordCount: currentWords,
      previousContext:
        chunks.length === 0
          ? ''
          : chunks[chunks.length - 1].blocks
              .slice(-2)
              .map((b) => b.content)
              .join(' ')
              .slice(-320),
    });
  }

  return chunks;
}
