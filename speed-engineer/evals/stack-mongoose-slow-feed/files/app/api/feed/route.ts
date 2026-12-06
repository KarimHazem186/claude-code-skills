import { NextResponse } from 'next/server'
import { connect } from '@/lib/mongo'
import { Post } from '@/models/Post'
import { User } from '@/models/User'

export async function GET(req: Request) {
  await connect()
  const page = Number(new URL(req.url).searchParams.get('page') ?? '1')

  const total = await Post.countDocuments({ status: 'published' })
  const posts = await Post.find({ status: 'published' })
    .sort({ createdAt: -1 })
    .skip((page - 1) * 20)
    .limit(20)

  const result = []
  for (const post of posts) {
    const author = await User.findById(post.authorId)
    result.push({ ...post.toObject(), author, likeCount: post.likes.length })
  }

  return NextResponse.json({ posts: result, total, pages: Math.ceil(total / 20) })
}
