import { Schema, model, models } from 'mongoose'

const userSchema = new Schema({
  name: { type: String, required: true },
  avatarUrl: String,
  email: { type: String, required: true, unique: true },
  bio: String,
})

export const User = models.User || model('User', userSchema)
