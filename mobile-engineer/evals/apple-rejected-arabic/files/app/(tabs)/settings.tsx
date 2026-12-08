import { View, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';

export default function Settings() {
  async function logout() {
    await supabase.auth.signOut();
    router.replace('/(auth)/login');
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ padding: 24, gap: 16 }}>
        <Text style={{ fontSize: 22, fontWeight: '600' }}>الإعدادات</Text>
        <Pressable onPress={() => router.push('/addresses')}><Text>عناويني</Text></Pressable>
        <Pressable onPress={logout}><Text style={{ color: 'red' }}>تسجيل الخروج</Text></Pressable>
      </View>
    </SafeAreaView>
  );
}
