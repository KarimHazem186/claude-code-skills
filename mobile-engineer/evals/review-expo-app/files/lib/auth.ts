import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

export async function login(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await AsyncStorage.setItem('access_token', data.session.access_token);
  await AsyncStorage.setItem('refresh_token', data.session.refresh_token);
  console.log('logged in, token:', data.session.access_token);
  return data.user;
}

export async function getToken() {
  return AsyncStorage.getItem('access_token');
}
