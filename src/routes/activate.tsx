import { createFileRoute } from '@tanstack/react-router';
import { pageHead } from '@/lib/command-model';
import { AuthPage } from '@/components/command/auth';
export const Route=createFileRoute('/activate')({head:()=>pageHead('Activate Staff Account'),component:()=> <AuthPage mode="activate"/>});
