import { createFileRoute } from '@tanstack/react-router';
import { pageHead } from '@/lib/command-model';
import { AuthPage } from '@/components/command/auth';
export const Route=createFileRoute('/reset-password')({head:()=>pageHead('Reset Password'),component:()=> <AuthPage mode="reset"/>});
