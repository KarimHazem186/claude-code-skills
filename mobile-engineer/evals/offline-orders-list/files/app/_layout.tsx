import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export function ErrorBoundary({ retry }: { retry: () => void }) {
  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <Stack />
    </SafeAreaProvider>
  );
}
