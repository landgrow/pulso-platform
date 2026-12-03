"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm, useFieldArray, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  createClientAccount,
  type CreateClientAccountResult,
} from "@/app/actions/admin";
import { TEAM_ROLE_LABELS } from "@/types/clientes";
import { RecursosPicker } from "@/components/acesso/recursos-picker";
import {
  ModulosEscolha,
  MODULOS_PADRAO,
  type EscolhaDeModulos,
} from "@/components/integracoes/modulos-escolha";
import { RECURSOS_PADRAO_EQUIPE } from "@/lib/acesso/recursos";
import { toast } from "sonner";
import { Loader2, MailCheck, Plus, Trash2, UserPlus } from "lucide-react";

const memberSchema = z.object({
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres"),
  email: z.string().email("Email inválido"),
  role: z.enum(["client_member", "client_viewer"]),
  recursos: z.array(z.string()),
});

const optionalEmail = z
  .string()
  .trim()
  .refine(
    (value) =>
      value.length === 0 || z.string().email().safeParse(value).success,
    "Email inválido",
  );

const schema = z.object({
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres"),
  email: optionalEmail,
  organizationName: z
    .string()
    .min(2, "Nome do cliente deve ter no mínimo 2 caracteres"),
  additionalMembers: z.array(memberSchema),
  modulos: z.record(z.string(), z.string()),
});

type FormData = z.infer<typeof schema>;

type CreatedAccount = Extract<CreateClientAccountResult, { success: true }>;

export function CreateClientAccountForm({
  compact = false,
}: {
  compact?: boolean;
}): JSX.Element {
  const [isLoading, setIsLoading] = useState(false);
  const [created, setCreated] = useState<CreatedAccount | null>(null);
  const [precisaConectar, setPrecisaConectar] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: "",
      additionalMembers: [],
      modulos: MODULOS_PADRAO,
    },
  });
  const modulos = useWatch({ control, name: "modulos" }) as EscolhaDeModulos;
  const equipe = useWatch({ control, name: "additionalMembers" });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "additionalMembers",
  });

  const onSubmit = async (data: FormData): Promise<void> => {
    setIsLoading(true);
    try {
      const result = await createClientAccount(data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setCreated(result);
      setPrecisaConectar(
        Object.values(data.modulos).some((modo) => modo === "integrado"),
      );
      reset({ email: "", additionalMembers: [], modulos: MODULOS_PADRAO });
      if (result.warnings.length > 0) {
        toast.warning(
          `Cliente cadastrado, mas houve problema com: ${result.warnings.join("; ")}`,
        );
      } else if (result.email) {
        toast.success("Cliente cadastrado e convite enviado");
      } else {
        toast.success("Cliente cadastrado");
      }
    } catch {
      toast.error("Erro ao criar acesso. Tente novamente.");
    } finally {
      setIsLoading(false);
    }
  };

  const form = (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="name">Nome do dono</Label>
          <Input
            id="name"
            type="text"
            placeholder="Nome de quem vai acessar"
            {...register("name")}
            disabled={isLoading}
          />
          {errors.name && (
            <p className="text-sm text-error">{errors.name.message}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email do dono (opcional)</Label>
          <Input
            id="email"
            type="text"
            inputMode="email"
            placeholder="cliente@empresa.com"
            autoComplete="off"
            {...register("email")}
            disabled={isLoading}
          />
          {errors.email && (
            <p className="text-sm text-error">{errors.email.message}</p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="organizationName">Nome do cliente</Label>
        <Input
          id="organizationName"
          type="text"
          placeholder="Como a empresa entra na carteira"
          {...register("organizationName")}
          disabled={isLoading}
        />
        {errors.organizationName && (
          <p className="text-sm text-error">
            {errors.organizationName.message}
          </p>
        )}
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <div>
          <p className="text-sm font-medium">Módulos do cliente</p>
          <p className="text-xs text-text-2">
            Para cada área: a empresa vai usar a do PULSO ou já tem sistema
            próprio e vamos integrar? Dá para mudar depois na aba Integrações.
          </p>
        </div>
        <ModulosEscolha
          value={modulos}
          onChange={(valor) => setValue("modulos", valor)}
          disabled={isLoading}
        />
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <div>
          <p className="text-sm font-medium">Outras pessoas da equipe</p>
          <p className="text-xs text-text-2">
            Sócio, financeiro, comercial — cada um recebe o convite.
          </p>
        </div>
        {fields.map((field, index) => (
          <div key={field.id} className="space-y-2">
            <div className="grid sm:grid-cols-[1fr_1fr_auto_auto] gap-2">
              <Input
                type="text"
                placeholder="Nome"
                {...register(`additionalMembers.${index}.name`)}
                disabled={isLoading}
              />
              <Input
                type="email"
                placeholder="email@empresa.com"
                autoComplete="off"
                {...register(`additionalMembers.${index}.email`)}
                disabled={isLoading}
              />
              <select
                className="flex h-9 rounded-md border border-border bg-surface-1 px-2 text-sm shadow-sm"
                {...register(`additionalMembers.${index}.role`)}
                disabled={isLoading}
              >
                <option value="client_member">
                  {TEAM_ROLE_LABELS.client_member}
                </option>
                <option value="client_viewer">
                  {TEAM_ROLE_LABELS.client_viewer}
                </option>
              </select>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => remove(index)}
                disabled={isLoading}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            <RecursosPicker
              value={equipe?.[index]?.recursos ?? []}
              onChange={(valor) =>
                setValue(`additionalMembers.${index}.recursos`, valor)
              }
              disabled={isLoading}
            />
          </div>
        ))}
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          append({
            name: "",
            email: "",
            role: "client_member",
            recursos: [...RECURSOS_PADRAO_EQUIPE],
          })
        }
        disabled={isLoading}
      >
        <Plus className="mr-1.5 h-3.5 w-3.5" />
        Adicionar pessoa
      </Button>

      <div>
        <Button type="submit" disabled={isLoading}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Criar acesso
        </Button>
      </div>
    </form>
  );

  return (
    <div className="space-y-6">
      {compact ? (
        form
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg">Criar acesso de cliente</CardTitle>
            </div>
            <CardDescription>
              Cria o cliente na carteira. O email do dono é opcional: se
              preencher, a pessoa recebe o convite para definir a própria senha.
              Sem email, o cliente entra mesmo assim.
            </CardDescription>
          </CardHeader>
          <CardContent>{form}</CardContent>
        </Card>
      )}

      {created && (
        <Card className="border-success/40">
          <CardHeader>
            <div className="flex items-center gap-2">
              <MailCheck className="h-5 w-5 text-success" />
              <CardTitle className="text-lg">
                {created.email ? "Convite enviado" : "Cliente cadastrado"}
              </CardTitle>
            </div>
            <CardDescription>
              {created.email
                ? `O dono (${created.email}) recebe um email com o link para definir a própria senha.`
                : "Empresa na carteira, sem convite de acesso. O email pode ser enviado depois."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-text-2">Organização: {created.slug}</p>
            {precisaConectar ? (
              <Button asChild size="sm">
                <Link href={`/admin/clientes/${created.slug}?tab=integracoes`}>
                  Conectar os sistemas do cliente
                </Link>
              </Button>
            ) : null}
            {created.warnings.length > 0 && (
              <div className="text-xs text-warning space-y-1">
                {created.warnings.map((w) => (
                  <p key={w}>⚠ {w}</p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
