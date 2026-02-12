"use server"

import { PrismaClient, Post } from '@prisma/client';
import { filterBadWords } from './filter-badwords';
import {
  postRateLimiter,
  commentRateLimiter,
  loveRateLimiter,
} from './advanced-rate-limiter';
import { getRateLimitIdentifier } from './ip-extractor';

const prisma = new PrismaClient({
  // Performance optimizations
  errorFormat: 'minimal',
});

interface NewPost {
  from: string;
  to: string;
  message: string;
}

interface NewComment {
  from: string;
  text: string;
}

// Cursor-based pagination for better performance
export async function getPosts(cursor?: string, take = 12) {
  try {
    return await prisma.post.findMany({
      include: {
        comments: {
          select: {
            id: true,
            from: true,
            text: true,
            timestamp: true,
          },
          orderBy: { timestamp: 'desc' },
          take: 3, // Limit comments per post
        },
      },
      orderBy: { timestamp: 'desc' },
      take,
      ...(cursor && { skip: 1, cursor: { id: cursor } }),
    });
  } catch (error) {
    console.error('[Storage] getPosts error:', error);
    throw new Error('Gagal mengambil data, coba lagi nanti.');
  }
}

export async function savePost(post: NewPost) {
  try {
    // Rate limiting check with advanced sliding window
    const identifier = getRateLimitIdentifier();
    const rateLimitCheck = await postRateLimiter.check(identifier);

    if (!rateLimitCheck.allowed) {
      const waitTime = rateLimitCheck.waitSeconds || 10;
      throw new Error(
        `Sabar ya, tunggu ${waitTime} detik sebelum posting lagi. (Pelanggaran terdeteksi)`
      );
    }

    // Check for duplicate
    const existingPost = await prisma.post.findFirst({
      where: {
        message: post.message,
        from: post.from || 'Anonim',
        timestamp: {
          // Only check last 10 minutes
          gt: new Date(Date.now() - 10 * 60 * 1000),
        },
      },
      select: { id: true },
    });

    if (existingPost) {
      throw new Error('Jangan spam ya, pesan sudah ada.');
    }

    const filteredFrom = filterBadWords(post.from || 'Anonim');
    const filteredTo = filterBadWords(post.to || '');
    const filteredMessage = filterBadWords(post.message);

    return await prisma.post.create({
      data: {
        from: filteredFrom,
        to: filteredTo,
        message: filteredMessage,
        timestamp: new Date(),
        loveCount: 0,
      },
      select: {
        id: true,
        from: true,
        to: true,
        message: true,
        timestamp: true,
        loveCount: true,
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    console.error('[Storage] savePost error:', error);
    throw new Error('Gagal membuat post, coba lagi nanti.');
  }
}

export async function updatePost(updatedPost: Post) {
  try {
    return await prisma.post.update({
      where: { id: updatedPost.id },
      data: updatedPost,
      select: {
        id: true,
        from: true,
        to: true,
        message: true,
        timestamp: true,
        loveCount: true,
      },
    });
  } catch (error) {
    console.error('[Storage] updatePost error:', error);
    throw new Error('Gagal update post, coba lagi nanti.');
  }
}

export async function addComment(postId: string, comment: NewComment) {
  try {
    // Rate limiting check with advanced sliding window
    const identifier = getRateLimitIdentifier();
    const rateLimitCheck = await commentRateLimiter.check(identifier);

    if (!rateLimitCheck.allowed) {
      const waitTime = rateLimitCheck.waitSeconds || 5;
      throw new Error(
        `Sabar ya, tunggu ${waitTime} detik sebelum komentar lagi.`
      );
    }

    // Check for duplicate comment
    const existingComment = await prisma.comment.findFirst({
      where: {
        text: comment.text,
        from: comment.from || 'Anonim',
        postId: postId,
        timestamp: {
          // Only check last 5 minutes
          gt: new Date(Date.now() - 5 * 60 * 1000),
        },
      },
      select: { id: true },
    });

    if (existingComment) {
      throw new Error('Sudah ada komentar yang sama, jangan spam.');
    }

    const filteredFrom = filterBadWords(comment.from || 'Anonim');
    const filteredText = filterBadWords(comment.text);

    return await prisma.comment.create({
      data: {
        from: filteredFrom,
        text: filteredText,
        postId,
        timestamp: new Date(),
      },
      select: {
        id: true,
        from: true,
        text: true,
        timestamp: true,
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    console.error('[Storage] addComment error:', error);
    throw new Error('Gagal tambah komentar, coba lagi nanti.');
  }
}

export async function toggleLove(postId: string) {
  try {
    // Rate limiting check (prevent rapid clicking)
    const identifier = getRateLimitIdentifier();
    const rateLimitCheck = await loveRateLimiter.check(identifier);

    if (!rateLimitCheck.allowed) {
      throw new Error('Jangan melesat, pelan-pelan ya.');
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, loveCount: true },
    });

    if (post) {
      return await prisma.post.update({
        where: { id: postId },
        data: { loveCount: post.loveCount + 1 },
        select: {
          id: true,
          loveCount: true,
        },
      });
    }

    throw new Error('Post tidak ditemukan.');
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    console.error('[Storage] toggleLove error:', error);
    throw new Error('Gagal update love, coba lagi nanti.');
  }
}
