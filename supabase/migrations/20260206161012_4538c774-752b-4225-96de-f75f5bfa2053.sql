-- Drop the existing admin policy that allows all admins to view profiles
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;

-- Create new policy that only allows the specific super admin to view all profiles
CREATE POLICY "Super admin can view all profiles" 
ON public.profiles 
FOR SELECT 
USING (
  auth.uid() = user_id OR 
  auth.uid() = 'a92225ef-03c5-4e36-97f2-2c0634629c4b'::uuid
);