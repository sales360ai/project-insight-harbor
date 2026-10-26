import { createFileRoute } from '@tanstack/react-router';
import { pageHead } from '@/lib/command-model';
import { AuthPage } from '@/components/command/auth';
export const Route=createFileRoute('/auth')({head:()=>pageHead('Staff Sign In'),component:()=> <AuthPage/>});
