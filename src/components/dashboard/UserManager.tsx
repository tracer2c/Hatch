import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Trash2, Edit, UserPlus, Eye, EyeOff } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

// Added Data Types to grant or restrict access to Users
const ALL_DATA_TYPES = ['egg-pack', 'fertility', 'residue', 'clears-injected'] as const;
type DataTypeId = typeof ALL_DATA_TYPES[number];

interface UserProfile {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  status: 'active' | 'inactive' | 'pending';
  created_at: string;
  allowed_data_types?: string[] | null;
  user_roles: Array<{
    role: 'company_admin' | 'operations_head' | 'staff';
  }>;
}

const UserManager = () => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    email: '',
    password: '',
    first_name: '',
    last_name: '',
    phone: '',
    role: 'staff' as 'company_admin' | 'operations_head' | 'staff',
    // If empty, we’ll treat it as "all forms allowed"
    allowedDataTypes: [] as DataTypeId[],
  });
  const { toast } = useToast();
  const { profile } = useAuth();

  useEffect(() => {
  if (profile?.company_id) {
    setLoading(true);
    fetchUsers();
  }
}, [profile?.company_id]);


  const fetchUsers = async () => {
    // If profile or company_id isn't loaded yet, don't hit Supabase
    if (!profile?.company_id) {
      setLoading(false);
      return;
    }

    try {
      const { data: profilesData, error: profilesError } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('company_id', profile.company_id)
        .order('created_at', { ascending: false });

      if (profilesError) throw profilesError;

      const { data: rolesData, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id, role')
        .eq('company_id', profile.company_id);

      if (rolesError) throw rolesError;

      const usersWithRoles = profilesData?.map(profileRow => ({
        ...profileRow,
        allowed_data_types: (profileRow as any).allowed_data_types ?? null,
        user_roles: rolesData?.filter(role => role.user_id === profileRow.id) || []
      })) || [];

      setUsers(usersWithRoles as UserProfile[]);
    } catch (error) {
      console.error('Error fetching users:', error);
      toast({
        title: "Error",
        description: "Failed to fetch users",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };


  const createUser = async () => {
    if (!newUser.email || !newUser.password) {
      toast({
        title: "Error",
        description: "Email and password are required",
        variant: "destructive"
      });
      return;
    }

    try {
      // Create user via Supabase Auth
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: newUser.email,
        password: newUser.password,
        options: {
          data: {
            first_name: newUser.first_name,
            last_name: newUser.last_name
          }
        }
      });

      if (authError) throw authError;

      console.log("Creating user with allowedDataTypes:", newUser.allowedDataTypes);
      
      if (authData.user) {
        // Ensure user_profiles row exists and is tied to auth.users.id
        const { error: profileUpsertError } = await supabase
          .from('user_profiles')
          .upsert(
            {
              id: authData.user.id,                       // use auth.users.id as PK
              company_id: profile?.company_id || null,    // same company as the admin creating them
              email: newUser.email,
              first_name: newUser.first_name || null,
              last_name: newUser.last_name || null,
              phone: newUser.phone || null,
              // If no specific forms selected, store NULL → treated as "all forms allowed"
              allowed_data_types:
                newUser.allowedDataTypes.length > 0
                  ? newUser.allowedDataTypes
                  : null,
              // You can set default status if you like:
              status: 'active',
            } as any,
            { onConflict: 'id' }
          );

        if (profileUpsertError) throw profileUpsertError;

        // Update role if different from default
        if (newUser.role !== 'company_admin') {
          const { error: roleError } = await supabase
            .from('user_roles')
            .update({ role: newUser.role })
            .eq('user_id', authData.user.id);

          if (roleError) throw roleError;
        }

        toast({
          title: "Success",
          description: "User created successfully",
        });

        setNewUser({
          email: '',
          password: '',
          first_name: '',
          last_name: '',
          phone: '',
          role: 'staff',
          allowedDataTypes: [],
        });
        setIsDialogOpen(false);
        fetchUsers();
      }


    } catch (error: any) {
      console.error('Error creating user:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to create user",
        variant: "destructive"
      });
    }
  };

  const updateUserStatus = async (userId: string, status: 'active' | 'inactive') => {
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ status })
        .eq('id', userId);

      if (error) throw error;

      toast({
        title: "Success",
        description: `User ${status === 'active' ? 'activated' : 'deactivated'} successfully`
      });

      fetchUsers();
    } catch (error) {
      console.error('Error updating user status:', error);
      toast({
        title: "Error",
        description: "Failed to update user status",
        variant: "destructive"
      });
    }
  };

  const updateUserRole = async (userId: string, role: 'company_admin' | 'operations_head' | 'staff') => {
    try {
      const { error } = await supabase
        .from('user_roles')
        .update({ role })
        .eq('user_id', userId);

      if (error) throw error;

      toast({
        title: "Success",
        description: "User role updated successfully"
      });

      fetchUsers();
    } catch (error) {
      console.error('Error updating user role:', error);
      toast({
        title: "Error",
        description: "Failed to update user role",
        variant: "destructive"
      });
    }
  };

  const updateUserPermissions = async (userId: string, types: DataTypeId[]) => {
    try {
      console.log("updateUserPermissions -> sending", { 
        userId, 
        company_id: profile?.company_id, 
        types 
      });

      const { error } = await supabase
        .from('user_profiles')
        .update({ allowed_data_types: types } as any)
        .eq('id', userId)
        .eq('company_id', profile?.company_id);

      if (error) throw error;

      toast({
        title: "Success",
        description: "Data entry access updated",
      });

      // Re-fetch to see the updated permissions reflected in UI
      fetchUsers();
    } catch (error) {
      console.error("Error updating user permissions:", error);
      toast({
        title: "Error",
        description: "Failed to update data entry access",
        variant: "destructive",
      });
    }
  };




  const toggleDataType = (id: DataTypeId) => {
    setNewUser(prev => ({
      ...prev,
      allowedDataTypes: prev.allowedDataTypes.includes(id)
        ? prev.allowedDataTypes.filter(x => x !== id)
        : [...prev.allowedDataTypes, id],
    }));
  };

  const getEffectiveAllowedTypes = (user: UserProfile): DataTypeId[] => {
  const column = (user.allowed_data_types || []) as string[];

    if (!column || column.length === 0) {
      // Legacy or unrestricted user → treat as "all forms allowed"
      return [...ALL_DATA_TYPES];
    }

    // Only keep IDs we actually know about
    return column.filter((id): id is DataTypeId => 
      (ALL_DATA_TYPES as readonly string[]).includes(id)
    );
  };


  const getRoleColor = (role: string) => {
    switch (role) {
      case 'company_admin': return 'bg-red-100 text-red-800';
      case 'operations_head': return 'bg-blue-100 text-blue-800';
      case 'staff': return 'bg-green-100 text-green-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'bg-green-100 text-green-800';
      case 'inactive': return 'bg-red-100 text-red-800';
      case 'pending': return 'bg-yellow-100 text-yellow-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  if (loading) {
    return <div className="p-4">Loading users...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">User Management</h2>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <UserPlus className="h-4 w-4 mr-2" />
              Add User
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Create New User</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="first_name">First Name</Label>
                  <Input
                    id="first_name"
                    value={newUser.first_name}
                    onChange={(e) => setNewUser({ ...newUser, first_name: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="last_name">Last Name</Label>
                  <Input
                    id="last_name"
                    value={newUser.last_name}
                    onChange={(e) => setNewUser({ ...newUser, last_name: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="email">Email *</Label>
                <Input
                  id="email"
                  type="email"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="password">Password *</Label>
                <Input
                  id="password"
                  type="password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="phone">Phone</Label>
                <Input
                  id="phone"
                  value={newUser.phone}
                  onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="role">Role</Label>
                <Select value={newUser.role} onValueChange={(value: any) => setNewUser({ ...newUser, role: value })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="staff">Staff</SelectItem>
                    <SelectItem value="operations_head">Operations Head</SelectItem>
                    <SelectItem value="company_admin">Company Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Data Entry Access</Label>
                <p className="text-xs text-muted-foreground mb-2">
                  If no forms are selected, this user will have access to <strong>all</strong> data entry forms.
                </p>
                <div className="space-y-2 mt-2">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="egg-pack"
                      checked={newUser.allowedDataTypes.includes('egg-pack')}
                      onCheckedChange={() => toggleDataType('egg-pack')}
                    />
                    <Label htmlFor="egg-pack" className="cursor-pointer">
                      Egg Pack Quality
                    </Label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="fertility"
                      checked={newUser.allowedDataTypes.includes('fertility')}
                      onCheckedChange={() => toggleDataType('fertility')}
                    />
                    <Label htmlFor="fertility" className="cursor-pointer">
                      Fertility Analysis
                    </Label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="residue"
                      checked={newUser.allowedDataTypes.includes('residue')}
                      onCheckedChange={() => toggleDataType('residue')}
                    />
                    <Label htmlFor="residue" className="cursor-pointer">
                      Residue Analysis
                    </Label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="clears-injected"
                      checked={newUser.allowedDataTypes.includes('clears-injected')}
                      onCheckedChange={() => toggleDataType('clears-injected')}
                    />
                    <Label htmlFor="clears-injected" className="cursor-pointer">
                      Clears & Injected
                    </Label>
                  </div>
                </div>
              </div>

              <Button onClick={createUser} className="w-full">
                Create User
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Company Users ({users.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Data Entry Access</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => {
                console.log("Rendering user row", {
                id: user.id,
                email: user.email,
                allowed_data_types: user.allowed_data_types,
              });
                const effectiveTypes = getEffectiveAllowedTypes(user);

                const handleToggleType = (type: DataTypeId) => {
                  const isChecked = effectiveTypes.includes(type);
                  let nextTypes: DataTypeId[];

                  if (isChecked) {
                    // Prevent unchecking the last remaining type -> avoid ending up with 0 and confusing semantics
                    if (effectiveTypes.length === 1) {
                      toast({
                        title: "At least one form required",
                        description: "Each user must have access to at least one data entry form.",
                        variant: "destructive",
                      });
                      return;
                    }
                    nextTypes = effectiveTypes.filter(t => t !== type);
                  } else {
                    nextTypes = [...effectiveTypes, type];
                  }

                  updateUserPermissions(user.id, nextTypes);
                };

                return (
                  <TableRow key={user.id}>
                    <TableCell>
                      {user.first_name && user.last_name 
                        ? `${user.first_name} ${user.last_name}`
                        : 'No name set'
                      }
                    </TableCell>
                    <TableCell>{user.email}</TableCell>
                    <TableCell>{user.phone || 'Not set'}</TableCell>
                    <TableCell>
                      <Select 
                        value={user.user_roles[0]?.role || 'staff'} 
                        onValueChange={(value) => updateUserRole(user.id, value as any)}
                      >
                        <SelectTrigger className="w-32">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="staff">Staff</SelectItem>
                          <SelectItem value="operations_head">Operations Head</SelectItem>
                          <SelectItem value="company_admin">Company Admin</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Badge className={getStatusColor(user.status)}>
                        {user.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {new Date(user.created_at).toLocaleDateString()}
                    </TableCell>

                    {/* NEW: Data Entry Access cell */}
                    <TableCell>
                      <div className="space-y-1 text-xs">
                        <div className="flex items-center space-x-2">
                          <Checkbox
                            id={`${user.id}-egg-pack`}
                            checked={effectiveTypes.includes('egg-pack')}
                            onCheckedChange={() => handleToggleType('egg-pack')}
                          />
                          <Label htmlFor={`${user.id}-egg-pack`} className="cursor-pointer">
                            Egg Pack
                          </Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Checkbox
                            id={`${user.id}-fertility`}
                            checked={effectiveTypes.includes('fertility')}
                            onCheckedChange={() => handleToggleType('fertility')}
                          />
                          <Label htmlFor={`${user.id}-fertility`} className="cursor-pointer">
                            Fertility
                          </Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Checkbox
                            id={`${user.id}-residue`}
                            checked={effectiveTypes.includes('residue')}
                            onCheckedChange={() => handleToggleType('residue')}
                          />
                          <Label htmlFor={`${user.id}-residue`} className="cursor-pointer">
                            Residue
                          </Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Checkbox
                            id={`${user.id}-clears-injected`}
                            checked={effectiveTypes.includes('clears-injected')}
                            onCheckedChange={() => handleToggleType('clears-injected')}
                          />
                          <Label htmlFor={`${user.id}-clears-injected`} className="cursor-pointer">
                            Clears & Injected
                          </Label>
                        </div>
                      </div>
                    </TableCell>

                    {/* Actions cell (unchanged) */}
                    <TableCell>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => updateUserStatus(
                            user.id, 
                            user.status === 'active' ? 'inactive' : 'active'
                          )}
                        >
                          {user.status === 'active' ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>

          </Table>
        </CardContent>
      </Card>
    </div>
  );
};

export default UserManager;