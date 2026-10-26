import { createFileRoute } from '@tanstack/react-router';
import { pageHead } from '@/lib/command-model';
import { ProfilePage } from '@/components/command/profile';
export const Route=createFileRoute('/_authenticated/profile')({head:()=>pageHead('My Profile'),component:ProfilePage});
