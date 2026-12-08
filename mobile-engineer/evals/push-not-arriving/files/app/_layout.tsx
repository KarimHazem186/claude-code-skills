import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { registerForPush } from '../lib/notifications';

export default function RootLayout() {
  useEffect(() => {
    registerForPush();
  }, []);
  return <Stack />;
}
