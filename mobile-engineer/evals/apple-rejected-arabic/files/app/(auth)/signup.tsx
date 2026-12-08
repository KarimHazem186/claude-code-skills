import { useState } from 'react';
import { View, TextInput, Pressable, Text, Alert } from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';

export default function SignUp() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');

  async function onSignUp() {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return Alert.alert('Error', error.message);
    if (data.user) await supabase.from('profiles').insert({ id: data.user.id, full_name: name });
    router.replace('/(tabs)');
  }

  return (
    <View style={{ padding: 24, gap: 12 }}>
      <TextInput placeholder="Name" value={name} onChangeText={setName} />
      <TextInput placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <TextInput placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />
      <Pressable onPress={onSignUp}><Text>Create account</Text></Pressable>
    </View>
  );
}
