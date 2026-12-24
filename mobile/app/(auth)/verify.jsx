import React from 'react';
import { Redirect } from 'expo-router';

export default function VerifyRedirect() {
  return <Redirect href="/(auth)/login" />;
}
