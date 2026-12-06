import { Schema, model, models, Types } from 'mongoose'

const postSchema = new Schema({
  authorId: { type: Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['draft', 'published'], default: 'draft' },
  title: { type: String, required: true },
  body: { type: String, required: true },
  likes: [{ type: Types.ObjectId, ref: 'User' }],
  createdAt: { type: Date, default: Date.now },
})

export const Post = models.Post || model('Post', postSchema)
