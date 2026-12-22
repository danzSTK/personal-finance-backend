import { formatCurrencyFromCents } from '@/shared/utils/formatters'
import { API_ERROR_CODES, type ApiErrorCode } from './apiErrorCodes'
import type { ApiErrorContext, ApiErrorPresentation } from './apiError.types'
import {
  getApiErrorCode,
  getApiErrorStatus,
  isApiNetworkError,
  parseApiFieldErrors,
  parsePlatformError,
  parseRetryAfterSeconds,
} from './parseApiError'

type Copy = Pick<ApiErrorPresentation, 'title' | 'description' | 'recovery'>

const codeCopy: Partial<Record<ApiErrorCode, Copy>> = {
  [API_ERROR_CODES.validation]: {
    title: 'Confira os dados informados',
    description: 'Corrija os campos destacados para continuar.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.badRequest]: requestRejected(),
  [API_ERROR_CODES.internalServer]: serviceUnavailable(),
  [API_ERROR_CODES.databaseUnavailable]: temporaryServiceUnavailable(),
  [API_ERROR_CODES.serviceUnavailable]: temporaryServiceUnavailable(),
  [API_ERROR_CODES.aggregateAmountOutOfRange]: {
    title: 'Não foi possível calcular os totais',
    description:
      'A soma dos valores excede o limite suportado para exibição. Reduza ou remova lançamentos de valor muito alto.',
    recovery: 'none',
  },
  [API_ERROR_CODES.payloadTooLarge]: {
    title: 'Conteúdo grande demais',
    description:
      'Os dados enviados passam do limite permitido. Reduza o conteúdo e tente novamente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.unsupportedMediaType]: requestRejected(),
  [API_ERROR_CODES.unauthorized]: sessionEnded(),
  [API_ERROR_CODES.tooManyRequests]: {
    title: 'Muitas tentativas em pouco tempo',
    description: 'Aguarde o bloqueio terminar antes de tentar novamente.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.invalidAccessToken]: sessionEnded(),
  [API_ERROR_CODES.invalidRefreshToken]: sessionEnded(),
  [API_ERROR_CODES.potentialSessionHijacking]: sessionEndedBySecurity(),
  [API_ERROR_CODES.authProviderAlreadyLinked]: {
    title: 'Método de acesso já vinculado',
    description: 'Este método já está disponível na sua conta.',
    recovery: 'none',
  },
  [API_ERROR_CODES.authProviderLinkedToAnotherUser]: {
    title: 'Método vinculado a outra conta',
    description: 'Use outro método de acesso ou entre na conta já vinculada.',
    recovery: 'none',
  },
  [API_ERROR_CODES.sessionNotFound]: {
    title: 'Sessão não encontrada',
    description: 'Ela pode já ter sido encerrada. Atualize a lista de sessões.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.emailVerificationRequired]: {
    title: 'Confirme seu email para continuar',
    description:
      'Sua sessão está ativa, mas os recursos financeiros ficam bloqueados até a confirmação.',
    recovery: 'none',
  },
  [API_ERROR_CODES.emailVerificationTokenInvalid]: {
    title: 'Este link não pode ser usado',
    description:
      'O link pode estar incompleto, já ter sido usado ou não pertencer a uma verificação válida.',
    recovery: 'sign-in',
  },
  [API_ERROR_CODES.emailVerificationTokenExpired]: {
    title: 'Este link expirou',
    description:
      'Por segurança, links de verificação duram 15 minutos. Entre na sua conta e solicite um novo envio.',
    recovery: 'sign-in',
  },
  [API_ERROR_CODES.emailVerificationCooldownActive]: {
    title: 'Aguarde para reenviar',
    description:
      'Um novo email já foi solicitado recentemente. Por segurança, aguarde antes de tentar de novo.',
    recovery: 'none',
  },
  [API_ERROR_CODES.emailVerificationDailyLimitExceeded]: {
    title: 'Limite de envios atingido',
    description:
      'Você já solicitou o número máximo de emails de verificação nas últimas 24 horas. Tente novamente mais tarde.',
    recovery: 'none',
  },
  [API_ERROR_CODES.emailVerificationUserBlocked]: {
    title: 'Esta conta não pode ser verificada agora',
    description:
      'O acesso desta conta está bloqueado. Entre em contato com o suporte para recuperar o acesso.',
    recovery: 'none',
  },
  [API_ERROR_CODES.emailVerificationStateUnavailable]: {
    title: 'Serviço indisponível no momento',
    description:
      'Não foi possível verificar o estado do reenvio. Seus dados continuam nesta tela.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.currentPasswordInvalid]: {
    title: 'Senha atual incorreta',
    description: 'Confira a senha atual e tente novamente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.newPasswordMustDiffer]: {
    title: 'Escolha uma nova senha',
    description: 'A nova senha precisa ser diferente da senha atual.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.passwordChangeEmailProviderRequired]: {
    title: 'Método por email não disponível',
    description:
      'Vincule email e senha à sua conta antes de tentar alterar a senha.',
    recovery: 'none',
  },
  [API_ERROR_CODES.passwordChangeBlocked]: {
    title: 'Alteração de senha bloqueada temporariamente',
    description:
      'Por segurança, aguarde o prazo informado antes de tentar novamente.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.passwordChangeCooldownActive]: {
    title: 'Aguarde antes de alterar novamente',
    description:
      'Sua senha foi alterada recentemente. Tente novamente após o prazo de segurança.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.passwordChangeDailyLimitExceeded]: {
    title: 'Limite diário atingido',
    description:
      'O limite de alterações de senha foi atingido. Aguarde o prazo informado.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.passwordChangeOperationPending]: {
    title: 'Alteração de senha em andamento',
    description:
      'Outra alteração ainda está sendo processada. Aguarde antes de tentar novamente.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.passwordChangeCostLimited]: {
    title: 'Aguarde para tentar novamente',
    description:
      'Esta proteção de segurança está temporariamente ativa. Tente novamente após o prazo informado.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.passwordChangeStateUnavailable]: {
    title: 'Serviço indisponível no momento',
    description:
      'Não foi possível verificar o estado da alteração. Seus dados continuam nesta tela.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.invalidUsernameFormat]: {
    title: 'Nome de usuário inválido',
    description: 'Revise o nome de usuário e tente novamente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.avatarFileTooLarge]: avatarTooLarge(),
  [API_ERROR_CODES.avatarUploadFailed]: {
    title: 'Serviço indisponível no momento',
    description:
      'Não foi possível enviar a foto agora. Tente novamente em instantes.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.invalidAvatarImage]: {
    title: 'Não foi possível ler esta imagem',
    description: 'Escolha outra foto em JPEG, PNG ou WebP e tente novamente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.unsupportedAvatarFile]: {
    title: 'Formato de imagem não aceito',
    description: 'Use uma foto em JPEG, PNG ou WebP.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.userEmailAlreadyExists]: {
    title: 'Este email já está em uso',
    description: 'Entre com esse email ou informe outro endereço.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.usernameAlreadyExists]: {
    title: 'Este nome de usuário já existe',
    description: 'Escolha outro nome de usuário para continuar.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.userNotFound]: {
    title: 'Usuário não encontrado',
    description: 'Atualize a página ou entre novamente para continuar.',
    recovery: 'sign-in',
  },
  [API_ERROR_CODES.userUpdateInputVoid]: {
    title: 'Nenhuma alteração para salvar',
    description: 'Altere pelo menos um campo antes de salvar.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.invalidUser]: {
    title: 'Dados do perfil inválidos',
    description: 'Revise os campos destacados e tente novamente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.accountAlreadyDefault]: {
    title: 'Esta já é a conta padrão',
    description: 'Nenhuma alteração foi necessária.',
    recovery: 'none',
  },
  [API_ERROR_CODES.accountArchived]: archivedAccount(),
  [API_ERROR_CODES.accountArchivedMutation]: archivedAccount(),
  [API_ERROR_CODES.accountCannotBeArchived]: {
    title: 'Esta conta não pode ser arquivada',
    description: 'Defina outra conta como padrão e tente novamente.',
    recovery: 'none',
  },
  [API_ERROR_CODES.accountCannotBeDefault]: {
    title: 'Esta conta não pode ser padrão',
    description: 'Restaure a conta antes de defini-la como padrão.',
    recovery: 'none',
  },
  [API_ERROR_CODES.accountHasScheduledTransactions]: {
    title: 'Existem movimentações agendadas',
    description:
      'Revise as movimentações futuras antes de arquivar esta conta.',
    recovery: 'none',
  },
  [API_ERROR_CODES.accountMustRemainActive]: {
    title: 'Mantenha pelo menos uma conta ativa',
    description: 'Crie ou restaure outra conta antes de arquivar esta.',
    recovery: 'none',
  },
  [API_ERROR_CODES.accountNotArchived]: {
    title: 'Esta conta já está ativa',
    description: 'Atualize a lista para ver o estado mais recente.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.accountNotFound]: {
    title: 'Conta não encontrada',
    description: 'Ela pode ter sido removida ou não estar mais disponível.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.accountTemplateNotFound]: {
    title: 'Instituição não disponível',
    description:
      'Ela pode ter saído do catálogo. Volte, atualize as opções e escolha outra instituição.',
    recovery: 'choose-target',
  },
  [API_ERROR_CODES.accountTemplateInputConflict]: {
    title: 'Não foi possível usar esta identidade',
    description:
      'Seus dados foram preservados. Volte à escolha da conta e tente novamente.',
    recovery: 'choose-target',
  },
  [API_ERROR_CODES.accountUpdateEmpty]: {
    title: 'Nenhuma alteração para salvar',
    description: 'Altere pelo menos um campo da conta antes de salvar.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.invalidAccount]: invalidAccount(),
  [API_ERROR_CODES.invalidAccountTemplate]: {
    title: 'Identidade da conta inválida',
    description: 'Escolha outra instituição, cor ou ícone para continuar.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.invalidAccountName]: invalidAccount(),
  [API_ERROR_CODES.categoryHasActiveSubcategories]: {
    title: 'Existem subcategorias ativas',
    description:
      'Arquive ou mova todas as subcategorias ativas antes de arquivar esta categoria principal.',
    recovery: 'none',
  },
  [API_ERROR_CODES.categoryHasBudgets]: {
    title: 'Esta categoria possui orçamentos vinculados',
    description:
      'Mescle esta categoria em outra ou remova os orçamentos vinculados antes de excluí-la.',
    recovery: 'choose-target',
  },
  [API_ERROR_CODES.categoryHasSubcategories]: {
    title: 'Esta categoria possui subcategorias',
    description:
      'Mova ou exclua todas as subcategorias vinculadas (ativas e arquivadas) antes de excluir esta categoria principal.',
    recovery: 'none',
  },
  [API_ERROR_CODES.categoryHasTransactions]: {
    title: 'Esta categoria possui lançamentos',
    description:
      'Escolha outra categoria para receber os lançamentos antes de excluir.',
    recovery: 'choose-target',
  },
  [API_ERROR_CODES.categoryHierarchyDepthExceeded]: {
    title: 'Limite de níveis atingido',
    description:
      'Subcategorias aceitam apenas 2 níveis. Escolha uma categoria principal ou mova/remova subcategorias vinculadas (inclusive arquivadas) antes de rebaixar esta categoria.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.categoryInvalidListQuery]: {
    title: 'Não foi possível aplicar estes filtros',
    description: 'Restaure os filtros e tente carregar a lista novamente.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.categoryInvalidMerge]: {
    title: 'Escolha outra categoria de destino',
    description: 'O destino precisa estar ativo e ser do mesmo tipo.',
    recovery: 'choose-target',
  },
  [API_ERROR_CODES.categoryMergeBudgetConflict]: {
    title: 'Conflito de orçamentos ao mesclar',
    description:
      'A categoria de origem e a de destino já possuem orçamentos nos mesmos meses. Escolha outro destino ou remova os orçamentos em conflito antes de mesclar.',
    recovery: 'choose-target',
  },
  [API_ERROR_CODES.categoryMergeBudgetLimitExceeded]: {
    title: 'Mesclagem excede o limite do orçamento',
    description:
      'Ao mesclar, a soma das subcategorias ultrapassaria o limite da categoria principal em um ou mais meses. Ajuste os orçamentos ou escolha outro destino.',
    recovery: 'choose-target',
  },
  [API_ERROR_CODES.categoryMoveBudgetLimitExceeded]: {
    title: 'Movimentação excede o limite do orçamento',
    description:
      'Mover esta subcategoria faria a soma dos orçamentos ultrapassar o limite da categoria principal. Ajuste os orçamentos ou escolha outra categoria principal.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.categoryNameAlreadyExists]: {
    title: 'Esta categoria já existe',
    description: 'Use outro nome ou edite a categoria existente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.categoryNotFound]: {
    title: 'Categoria não encontrada',
    description: 'Ela pode ter sido removida ou não estar mais disponível.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.categoryNotManageable]: {
    title: 'Esta categoria não pode ser alterada',
    description: 'Atualize a lista para verificar o estado atual da categoria.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.categoryParentArchived]: {
    title: 'Categoria principal arquivada',
    description:
      'Restaure a categoria principal antes de criar, mover ou restaurar uma subcategoria nela.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.categoryParentNotFound]: {
    title: 'Categoria principal indisponível',
    description:
      'A categoria principal escolhida não existe mais ou não pode receber subcategorias. Escolha outra opção.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.categoryParentTypeMismatch]: {
    title: 'Tipo incompatível com a categoria principal',
    description:
      'Escolha uma categoria principal do mesmo tipo (receita ou despesa).',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.categoryUpdateEmpty]: {
    title: 'Nenhuma alteração para salvar',
    description: 'Altere pelo menos um campo da categoria antes de salvar.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.invalidCategory]: {
    title: 'Dados da categoria inválidos',
    description: 'Revise os campos destacados e tente novamente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.technicalCategoryCannotBeCreated]: {
    title: 'Este tipo de categoria é reservado',
    description: 'Escolha uma categoria de receita, despesa ou investimento.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.invalidTransaction]: {
    title: 'Revise os dados da transação',
    description:
      'Alguma informação não combina com as regras financeiras. Corrija os campos e tente novamente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.accountAmountLimitExceeded]: {
    title: 'Limite de valores da conta atingido',
    description:
      'Esta alteração ultrapassa o volume máximo suportado para a conta. Informe um valor menor ou escolha outra conta.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.balanceAdjustmentNoDifference]: {
    title: 'O saldo já está atualizado',
    description:
      'O saldo atual da conta já corresponde ao valor informado. Confira o saldo atualizado ou informe outro valor.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.transactionAccountUnavailable]: {
    title: 'Conta indisponível',
    description: 'Escolha uma conta ativa para continuar.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.transactionAlreadyEffective]: {
    title: 'Transação já efetivada',
    description: 'Atualize a lista para ver o estado mais recente.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.transactionCannotDeleteTransfer]: {
    title: 'Transferência não pode ser excluída',
    description:
      'Nesta versão, corrija com uma transferência no sentido contrário.',
    recovery: 'none',
  },
  [API_ERROR_CODES.transactionCategoryIncompatible]: {
    title: 'Categoria incompatível',
    description: 'Use uma categoria do mesmo tipo da transação.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.transactionCategoryUnavailable]: {
    title: 'Categoria indisponível',
    description: 'Escolha uma categoria ativa para este tipo de transação.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.transactionInvalidStateTransition]: {
    title: 'Esta mudança não está disponível',
    description: 'Atualize os dados e tente novamente.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.transactionNotFound]: {
    title: 'Transação não encontrada',
    description: 'Ela pode ter sido excluída ou não estar mais disponível.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.transactionUpdateEmpty]: {
    title: 'Nenhuma alteração para salvar',
    description: 'Altere pelo menos um campo antes de salvar.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.transactionTypeDoesNotSupportAttachments]: {
    title: 'Tipo de transação sem suporte a comprovantes',
    description:
      'Apenas transações de receita e despesa aceitam comprovantes anexados.',
    recovery: 'none',
  },
  [API_ERROR_CODES.transactionAttachmentLimitExceeded]: {
    title: 'Limite de comprovantes atingido',
    description:
      'Cada transação pode ter no máximo 3 comprovantes anexados.',
    recovery: 'none',
  },
  [API_ERROR_CODES.attachmentFileTooLarge]: {
    title: 'Arquivo muito grande',
    description:
      'Cada imagem deve ter no máximo 5 MB.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.unsupportedAttachmentFile]: {
    title: 'Formato não suportado',
    description:
      'Envie apenas comprovantes em formato PNG, JPEG ou WebP.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.attachmentDimensionsExceeded]: {
    title: 'Dimensões da imagem excedidas',
    description:
      'A resolução máxima permitida para o comprovante é de 60 Megapixels.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.invalidAttachmentPosition]: {
    title: 'Posição inválida',
    description:
      'Não foi possível salvar a nova ordem dos comprovantes. Tente novamente.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.transactionAttachmentNotFound]: {
    title: 'Comprovante não encontrado',
    description:
      'O comprovante selecionado pode já ter sido removido.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.fiscalNoteInvalidInput]: {
    title: 'Código da NFC-e inválido',
    description:
      'Confira se o QR Code foi lido por completo ou se os 44 dígitos da chave estão corretos.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.invalidFiscalNote]: {
    title: 'Não foi possível validar esta nota fiscal',
    description:
      'Os dados desta nota fiscal não atendem às regras esperadas.',
    recovery: 'none',
  },
  [API_ERROR_CODES.fiscalNoteNotFound]: {
    title: 'Nota fiscal não encontrada',
    description: 'Nenhuma nota fiscal está vinculada a esta despesa.',
    recovery: 'none',
  },
  [API_ERROR_CODES.fiscalNoteSefazNotFound]: {
    title: 'Nota fiscal não encontrada na SEFAZ',
    description:
      'Verifique se a nota já foi autorizada ou se a chave de acesso está correta.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.fiscalNoteAlreadyImported]: {
    title: 'Esta nota fiscal já foi importada',
    description:
      'Esta NFC-e já está vinculada a uma despesa ativa na sua conta.',
    recovery: 'none',
  },
  [API_ERROR_CODES.transactionAlreadyHasFiscalNote]: {
    title: 'Esta despesa já possui uma nota fiscal',
    description: 'Desvincule a nota fiscal atual antes de anexar outra.',
    recovery: 'none',
  },
  [API_ERROR_CODES.transactionTypeDoesNotSupportFiscalNote]: {
    title: 'Apenas despesas aceitam NFC-e',
    description:
      'Escolha uma transação do tipo despesa para vincular esta nota fiscal.',
    recovery: 'none',
  },
  [API_ERROR_CODES.fiscalNoteUnsupportedUf]: {
    title: 'Estado ainda não suportado',
    description:
      'A leitura automática de NFC-e para o estado desta nota fiscal ainda não está disponível.',
    recovery: 'none',
  },
  [API_ERROR_CODES.fiscalNoteHomologationNotAllowed]: {
    title: 'Nota de teste não permitida',
    description:
      'Apenas notas fiscais emitidas em ambiente de produção podem ser importadas.',
    recovery: 'none',
  },
  [API_ERROR_CODES.fiscalNoteCancelledOrDenied]: {
    title: 'Nota fiscal cancelada ou denegada',
    description:
      'A SEFAZ informou que este documento fiscal não é mais válido.',
    recovery: 'none',
  },
  [API_ERROR_CODES.fiscalNoteRateLimitExceeded]: {
    title: 'Muitas consultas em sequência',
    description:
      'Você atingiu o limite temporário de consultas. Aguarde alguns instantes antes de consultar outra nota.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.fiscalNoteParseFailed]: {
    title: 'Não conseguimos ler o retorno da SEFAZ',
    description:
      'O formato retornado pela SEFAZ não pôde ser processado agora. Tente novamente mais tarde.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.fiscalNoteResponseTooLarge]: {
    title: 'Resposta da SEFAZ excedeu o limite suportado',
    description:
      'Não foi possível processar esta consulta agora. Tente novamente mais tarde.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.sefazTemporarilyUnavailable]: {
    title: 'SEFAZ temporariamente indisponível',
    description:
      'Não foi possível consultar a SEFAZ agora. Tente novamente em instantes.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.sefazTimeout]: {
    title: 'A SEFAZ demorou para responder',
    description:
      'A consulta excedeu o tempo esperado. Tente novamente em instantes.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.invalidBudget]: {
    title: 'Dados do orçamento inválidos',
    description:
      'Revise a categoria, o mês de referência e o valor informado e tente novamente.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.budgetCopySameMonth]: {
    title: 'Escolha meses diferentes para copiar',
    description: 'O mês de origem e o mês de destino não podem ser iguais.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.budgetNotFound]: {
    title: 'Orçamento não encontrado',
    description:
      'Ele pode ter sido removido ou não estar mais disponível. Atualize a tela para conferir.',
    recovery: 'retry',
  },
  [API_ERROR_CODES.budgetCategoryNotFound]: {
    title: 'Categoria não encontrada',
    description:
      'A categoria selecionada não existe mais ou não está disponível. Escolha outra categoria.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.budgetAlreadyExists]: {
    title: 'Já existe um orçamento para esta categoria',
    description:
      'Esta categoria já possui um limite definido neste mês. Edite o orçamento existente ou escolha outra categoria.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.budgetCategoryIneligible]: {
    title: 'Categoria não aceita orçamento',
    description:
      'Orçamentos mensais estão disponíveis apenas para categorias de despesa. Escolha uma categoria de despesa.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.budgetCategoryArchived]: {
    title: 'Esta categoria está arquivada',
    description:
      'Restaure a categoria antes de criar um orçamento para ela ou escolha outra categoria ativa.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.budgetParentLimitExceeded]: {
    title: 'Limite da categoria principal excedido',
    description:
      'A soma das subcategorias ultrapassaria o limite da categoria principal neste mês. Informe um valor menor ou aumente o limite da categoria principal.',
    recovery: 'correct-fields',
  },
  [API_ERROR_CODES.budgetLimitBelowSubcategoriesSum]: {
    title: 'Limite menor que a soma das subcategorias',
    description:
      'O limite da categoria principal não pode ser menor que a soma dos orçamentos das subcategorias neste mês. Informe um valor maior ou reduza as subcategorias antes.',
    recovery: 'correct-fields',
  },
}

const contextFallbacks: Record<ApiErrorContext, Copy> = {
  'auth.sign-in': {
    title: 'Não foi possível entrar',
    description: 'Confira seu email e senha e tente novamente.',
    recovery: 'correct-fields',
  },
  'auth.sign-up': {
    title: 'Não foi possível criar sua conta',
    description: 'Revise os dados informados e tente novamente.',
    recovery: 'correct-fields',
  },
  'auth.email-verification.confirm': {
    title: 'Não foi possível confirmar seu email',
    description:
      'Confira se o link está completo e tente novamente. Se ele expirou, solicite um novo envio.',
    recovery: 'retry',
  },
  'auth.email-verification.resend': {
    title: 'Não foi possível reenviar o email',
    description:
      'Sua sessão continua ativa. Aguarde um momento e tente novamente.',
    recovery: 'retry',
  },
  'auth.link-email': {
    title: 'Não foi possível vincular email e senha',
    description: 'Revise os dados informados e tente novamente.',
    recovery: 'correct-fields',
  },
  'auth.link-google': {
    title: 'Não foi possível vincular o Google',
    description: 'Tente novamente ou mantenha seu método de acesso atual.',
    recovery: 'retry',
  },
  'auth.password.change': {
    title: 'Não foi possível alterar a senha',
    description:
      'Seus dados continuam nesta tela. Revise as senhas e tente novamente.',
    recovery: 'retry',
  },
  'auth.sessions.list': loadFailure('as sessões'),
  'auth.sessions.revoke': {
    title: 'Não foi possível encerrar a sessão',
    description: 'Atualize a lista e tente novamente.',
    recovery: 'retry',
  },
  'user.avatar.remove': actionFailure('remover a foto de perfil'),
  'user.avatar.update': {
    title: 'Não foi possível atualizar a foto',
    description:
      'Ajuste a imagem ou tente outra foto. Sua foto atual foi preservada.',
    recovery: 'correct-fields',
  },
  'user.changelog.seen': {
    title: 'Não foi possível sincronizar suas notificações',
    description: 'Confira sua conexão e tente novamente em instantes.',
    recovery: 'retry',
  },
  'user.profile.update': {
    title: 'Não foi possível salvar o perfil',
    description:
      'Seus dados continuam nesta tela. Revise os campos e tente novamente.',
    recovery: 'correct-fields',
  },
  'user.username.availability': {
    title: 'Não foi possível verificar o usuário',
    description: 'Aguarde um momento e tente verificar novamente.',
    recovery: 'retry',
  },
  'user.username.update': {
    title: 'Não foi possível alterar o usuário',
    description:
      'O nome informado foi preservado. Revise o campo e tente novamente.',
    recovery: 'correct-fields',
  },
  'accounts.list': loadFailure('suas contas'),
  'accounts.templates': loadFailure('as instituições disponíveis'),
  'accounts.summary': loadFailure('o resumo de saldos'),
  'accounts.create': saveFailure('criar a conta'),
  'accounts.update': saveFailure('salvar as alterações da conta'),
  'accounts.archive': actionFailure('arquivar esta conta'),
  'accounts.unarchive': actionFailure('restaurar esta conta'),
  'accounts.set-default': actionFailure('definir esta conta como padrão'),
  'categories.list': loadFailure('as categorias'),
  'categories.metadata': loadFailure('as opções de cor e ícone'),
  'categories.create': saveFailure('criar a categoria'),
  'categories.update': saveFailure('salvar as alterações da categoria'),
  'categories.archive': actionFailure('arquivar esta categoria'),
  'categories.unarchive': actionFailure('restaurar esta categoria'),
  'categories.delete': actionFailure('excluir esta categoria'),
  'categories.merge-delete': actionFailure(
    'mover os lançamentos e excluir a categoria'
  ),
  'transactions.list': loadFailure('as transações'),
  'transactions.detail': loadFailure('os detalhes da transação'),
  'transactions.create': saveFailure('criar a transação'),
  'transactions.balance-adjustment': {
    title: 'Não foi possível aplicar o reajuste',
    description:
      'Seus dados continuam nesta tela. Revise as informações e tente novamente.',
    recovery: 'retry',
  },
  'transactions.update': saveFailure('salvar as alterações da transação'),
  'transactions.confirm': actionFailure('efetivar esta transação'),
  'transactions.delete': actionFailure('excluir esta transação'),
  'transactions.attachments.list': loadFailure('os comprovantes da transação'),
  'transactions.attachments.add': {
    title: 'Não foi possível enviar os comprovantes',
    description:
      'Verifique se os arquivos são PNG, JPEG ou WebP de até 5 MB e tente novamente.',
    recovery: 'retry',
  },
  'transactions.attachments.reorder': {
    title: 'Não foi possível reordenar os comprovantes',
    description: 'Tente alterar a posição novamente.',
    recovery: 'retry',
  },
  'transactions.attachments.delete': actionFailure('excluir este comprovante'),
  'fiscal-notes.preview': {
    title: 'Não foi possível consultar a NFC-e',
    description:
      'Confira sua conexão ou os dados da nota e tente novamente.',
    recovery: 'retry',
  },
  'fiscal-notes.import': saveFailure('importar a NFC-e'),
  'fiscal-notes.link': actionFailure('vincular a NFC-e à despesa'),
  'fiscal-notes.list': loadFailure('as notas fiscais'),
  'fiscal-notes.get': loadFailure('a nota fiscal'),
  'fiscal-notes.unlink': actionFailure('desvincular a nota fiscal'),
  'budgets.overview': loadFailure('os orçamentos do mês'),
  'budgets.create': saveFailure('criar o orçamento'),
  'budgets.update': saveFailure('salvar as alterações do orçamento'),
  'budgets.delete': actionFailure('excluir este orçamento'),
  'budgets.copy': actionFailure('copiar os orçamentos'),
  generic: serviceUnavailable(),
}

export const resolveApiError = (
  error: unknown,
  context: ApiErrorContext = 'generic'
): ApiErrorPresentation => {
  const platformError = parsePlatformError(error)
  const statusCode = getApiErrorStatus(error)
  const code = getApiErrorCode(error)
  const fieldErrors = parseApiFieldErrors(platformError)
  const isNetworkError = isApiNetworkError(error)
  const retryAfterSeconds = parseRetryAfterSeconds(error)
  const details = platformError?.details ?? null

  const copy = resolveCopy(
    code,
    statusCode,
    context,
    isNetworkError,
    retryAfterSeconds,
    details,
    fieldErrors.length > 0
  )

  return {
    code,
    statusCode,
    fieldErrors,
    isNetworkError,
    retryAfterSeconds,
    ...copy,
  }
}

const YEAR_MONTH_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFiniteNonNegativeNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const isPositiveFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  Number.isInteger(value) &&
  value > 0

const formatYearMonthToBr = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null
  }

  const match = YEAR_MONTH_REGEX.exec(value.trim())

  if (!match) {
    return null
  }

  const [, year, month] = match
  return `${month}/${year}`
}

const formatYearMonthsList = (
  rawMonths: readonly unknown[],
  maxVisible = 4
): { text: string; count: number } | null => {
  const uniqueFormatted: string[] = []
  const seen = new Set<string>()

  for (const raw of rawMonths) {
    const formatted = formatYearMonthToBr(raw)

    if (formatted && !seen.has(formatted)) {
      seen.add(formatted)
      uniqueFormatted.push(formatted)
    }
  }

  if (uniqueFormatted.length === 0) {
    return null
  }

  const visible = uniqueFormatted.slice(0, maxVisible)
  const remaining = uniqueFormatted.length - visible.length
  const text =
    remaining > 0
      ? `${visible.join(', ')} e mais ${remaining}`
      : visible.join(', ')

  return { text, count: uniqueFormatted.length }
}

const extractConflictYearMonths = (
  details: Record<string, unknown> | null
): { text: string; count: number } | null => {
  const conflicts = details?.conflicts

  if (!Array.isArray(conflicts)) {
    return null
  }

  const rawYearMonths = conflicts.map((item) =>
    isRecord(item) ? item.yearMonth : null
  )

  return formatYearMonthsList(rawYearMonths)
}

const resolveBudgetDetailsCopy = (
  code: string | null,
  details: Record<string, unknown> | null
): Copy | null => {
  if (!code || !details) {
    return null
  }

  if (code === API_ERROR_CODES.budgetParentLimitExceeded) {
    const availableCents = isFiniteNonNegativeNumber(
      details.availableForChildrenCents
    )
      ? details.availableForChildrenCents
      : null
    const parentLimitCents = isFiniteNonNegativeNumber(details.parentLimitCents)
      ? details.parentLimitCents
      : null

    if (availableCents !== null && parentLimitCents !== null) {
      return {
        title: 'Limite da categoria principal excedido',
        description: `A soma das subcategorias ultrapassaria o limite da categoria principal. Disponível neste mês: ${formatCurrencyFromCents(availableCents)} (teto de ${formatCurrencyFromCents(parentLimitCents)}).`,
        recovery: 'correct-fields',
      }
    }

    if (availableCents !== null) {
      return {
        title: 'Limite da categoria principal excedido',
        description: `A soma das subcategorias ultrapassaria o limite da categoria principal. Disponível neste mês: ${formatCurrencyFromCents(availableCents)}.`,
        recovery: 'correct-fields',
      }
    }

    if (parentLimitCents !== null) {
      return {
        title: 'Limite da categoria principal excedido',
        description: `A soma das subcategorias ultrapassaria o limite da categoria principal (teto de ${formatCurrencyFromCents(parentLimitCents)}) neste mês. Informe um valor menor ou aumente o limite da categoria principal.`,
        recovery: 'correct-fields',
      }
    }

    return null
  }

  if (code === API_ERROR_CODES.budgetLimitBelowSubcategoriesSum) {
    const childrenSumCents = isFiniteNonNegativeNumber(details.childrenSumCents)
      ? details.childrenSumCents
      : null

    if (childrenSumCents === null) {
      return null
    }

    const deficitCents = isPositiveFiniteNumber(details.deficitCents)
      ? details.deficitCents
      : null

    const description =
      deficitCents !== null
        ? `As subcategorias já somam ${formatCurrencyFromCents(childrenSumCents)} neste mês (faltam ${formatCurrencyFromCents(deficitCents)}). Informe um valor igual ou maior ou reduza as subcategorias antes.`
        : `As subcategorias já somam ${formatCurrencyFromCents(childrenSumCents)} neste mês. Informe um valor igual ou maior ou reduza as subcategorias antes.`

    return {
      title: 'Limite menor que a soma das subcategorias',
      description,
      recovery: 'correct-fields',
    }
  }

  if (code === API_ERROR_CODES.categoryHasBudgets) {
    if (!isPositiveInteger(details.budgetsCount)) {
      return null
    }

    const budgetsCount = details.budgetsCount
    const description =
      budgetsCount === 1
        ? 'Esta categoria possui 1 orçamento vinculado. Mescle-a em outra categoria ou remova o orçamento antes de excluí-la.'
        : `Esta categoria possui ${budgetsCount} orçamentos vinculados. Mescle-a em outra categoria ou remova os orçamentos antes de excluí-la.`

    return {
      title: 'Esta categoria possui orçamentos vinculados',
      description,
      recovery: 'choose-target',
    }
  }

  if (code === API_ERROR_CODES.categoryMergeBudgetConflict) {
    const conflictingYearMonths = details.conflictingYearMonths

    if (!Array.isArray(conflictingYearMonths)) {
      return null
    }

    const formatted = formatYearMonthsList(conflictingYearMonths)

    if (!formatted) {
      return null
    }

    const description =
      formatted.count === 1
        ? `Origem e destino já possuem orçamento em ${formatted.text}. Remova o orçamento em conflito ou escolha outro destino.`
        : `Origem e destino já possuem orçamento nos meses ${formatted.text}. Remova os orçamentos em conflito ou escolha outro destino.`

    return {
      title: 'Conflito de orçamentos ao mesclar',
      description,
      recovery: 'choose-target',
    }
  }

  if (code === API_ERROR_CODES.categoryMergeBudgetLimitExceeded) {
    const formatted = extractConflictYearMonths(details)

    if (!formatted) {
      return null
    }

    const description =
      formatted.count === 1
        ? `A mesclagem ultrapassaria o limite da categoria principal em ${formatted.text}. Ajuste o orçamento desse mês ou escolha outro destino.`
        : `A mesclagem ultrapassaria o limite da categoria principal nos meses ${formatted.text}. Ajuste os orçamentos desses meses ou escolha outro destino.`

    return {
      title: 'Mesclagem excede o limite do orçamento',
      description,
      recovery: 'choose-target',
    }
  }

  if (code === API_ERROR_CODES.categoryMoveBudgetLimitExceeded) {
    const formatted = extractConflictYearMonths(details)

    if (!formatted) {
      return null
    }

    const description =
      formatted.count === 1
        ? `Mover esta categoria ultrapassaria o limite da categoria principal em ${formatted.text}. Ajuste o orçamento desse mês ou escolha outra categoria principal.`
        : `Mover esta categoria ultrapassaria o limite da categoria principal nos meses ${formatted.text}. Ajuste os orçamentos desses meses ou escolha outra categoria principal.`

    return {
      title: 'Movimentação excede o limite do orçamento',
      description,
      recovery: 'correct-fields',
    }
  }

  return null
}

const formatRetrySeconds = (seconds: number): string =>
  `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}`

const READ_CONTEXTS: ReadonlySet<ApiErrorContext> = new Set<ApiErrorContext>([
  'auth.sessions.list',
  'accounts.list',
  'accounts.templates',
  'accounts.summary',
  'categories.list',
  'categories.metadata',
  'transactions.list',
  'transactions.detail',
  'transactions.attachments.list',
  'fiscal-notes.list',
  'fiscal-notes.get',
  'budgets.overview',
])

const resolveCopy = (
  code: string | null,
  statusCode: number | null,
  context: ApiErrorContext,
  isNetworkError: boolean,
  retryAfterSeconds: number | null,
  details: Record<string, unknown> | null,
  hasFieldErrors: boolean
): Copy => {
  if (
    code === API_ERROR_CODES.validation &&
    !hasFieldErrors &&
    READ_CONTEXTS.has(context)
  ) {
    return contextFallbacks[context]
  }

  if (
    context === 'auth.sign-in' &&
    (code === API_ERROR_CODES.unauthorized || statusCode === 401)
  ) {
    return contextFallbacks[context]
  }

  if (
    context === 'transactions.balance-adjustment' &&
    code === API_ERROR_CODES.transactionCategoryUnavailable
  ) {
    return {
      title: 'Não foi possível registrar o reajuste',
      description:
        'A configuração técnica de ajuste não está disponível para sua conta no momento.',
      recovery: 'retry',
    }
  }

  if (
    (context === 'transactions.update' || context === 'transactions.confirm') &&
    code === API_ERROR_CODES.transactionTypeDoesNotSupportFiscalNote
  ) {
    return {
      title: 'Tipo da transação não pode ser alterado',
      description:
        'Desvincule a nota fiscal antes de alterar o tipo desta transação.',
      recovery: 'none',
    }
  }

  if (
    context === 'fiscal-notes.list' &&
    code === API_ERROR_CODES.fiscalNoteInvalidInput
  ) {
    return {
      title: 'Filtros inválidos',
      description:
        'Confira os filtros de data, valor ou CNPJ informados e tente novamente.',
      recovery: 'correct-fields',
    }
  }

  if (
    code === API_ERROR_CODES.fiscalNoteRateLimitExceeded &&
    retryAfterSeconds !== null
  ) {
    return {
      title: 'Muitas consultas em sequência',
      description: `Aguarde ${formatRetrySeconds(retryAfterSeconds)} para consultar outra nota fiscal.`,
      recovery: 'retry',
    }
  }

  if (
    code === API_ERROR_CODES.sefazTemporarilyUnavailable &&
    retryAfterSeconds !== null
  ) {
    return {
      title: 'SEFAZ temporariamente indisponível',
      description: `Aguarde ${formatRetrySeconds(retryAfterSeconds)} e tente novamente.`,
      recovery: 'retry',
    }
  }

  const budgetDetailsCopy = resolveBudgetDetailsCopy(code, details)

  if (budgetDetailsCopy) {
    return budgetDetailsCopy
  }

  return (
    (code ? codeCopy[code as ApiErrorCode] : undefined) ??
    resolveStatusFallback(statusCode, context, isNetworkError)
  )
}

const resolveStatusFallback = (
  statusCode: number | null,
  context: ApiErrorContext,
  isNetworkError: boolean
): Copy => {
  if (isNetworkError) {
    return {
      title: 'Sem conexão com o serviço',
      description:
        'Confira sua conexão e tente novamente. Seus dados continuam nesta tela.',
      recovery: 'retry',
    }
  }

  if (statusCode === 401) {
    if (context === 'auth.sign-in') {
      return contextFallbacks[context]
    }

    return sessionEnded()
  }

  if (statusCode === 404) {
    return {
      title: 'Conteúdo não encontrado',
      description:
        'Atualize a página para verificar as informações mais recentes.',
      recovery: 'retry',
    }
  }

  if (statusCode === 409) {
    return {
      title: 'Esta ação não está disponível agora',
      description:
        'O estado atual deste item impede a alteração. Atualize os dados e tente novamente.',
      recovery: 'retry',
    }
  }

  if (statusCode === 429) {
    return {
      title: 'Muitas tentativas em pouco tempo',
      description: 'Aguarde alguns instantes antes de tentar novamente.',
      recovery: 'retry',
    }
  }

  if (statusCode === 503) {
    return temporaryServiceUnavailable()
  }

  if (statusCode !== null && statusCode >= 500) {
    return serviceUnavailable()
  }

  return contextFallbacks[context]
}

function temporaryServiceUnavailable(): Copy {
  return {
    title: 'Serviço temporariamente indisponível',
    description:
      'Aguarde alguns instantes e tente novamente. Seus dados continuam nesta tela.',
    recovery: 'retry',
  }
}

function serviceUnavailable(): Copy {
  return {
    title: 'Serviço indisponível no momento',
    description:
      'Não foi possível concluir esta ação agora. Seus dados continuam nesta tela.',
    recovery: 'retry',
  }
}

function sessionEnded(): Copy {
  return {
    title: 'Sua sessão terminou',
    description: 'Entre novamente para continuar com segurança.',
    recovery: 'sign-in',
  }
}

function sessionEndedBySecurity(): Copy {
  return {
    title: 'Sua sessão foi encerrada por segurança',
    description: 'Entre novamente para continuar.',
    recovery: 'sign-in',
  }
}

function requestRejected(): Copy {
  return {
    title: 'Não foi possível enviar estes dados',
    description: 'Atualize a página e tente novamente.',
    recovery: 'retry',
  }
}

function archivedAccount(): Copy {
  return {
    title: 'Esta conta está arquivada',
    description: 'Restaure a conta antes de fazer alterações.',
    recovery: 'none',
  }
}

function invalidAccount(): Copy {
  return {
    title: 'Dados da conta inválidos',
    description: 'Revise os campos destacados e tente novamente.',
    recovery: 'correct-fields',
  }
}

function avatarTooLarge(): Copy {
  return {
    title: 'Imagem muito grande',
    description: 'Escolha uma foto de até 5 MB para continuar.',
    recovery: 'correct-fields',
  }
}

function loadFailure(resource: string): Copy {
  return {
    title: `Não foi possível carregar ${resource}`,
    description: 'Confira sua conexão e tente novamente.',
    recovery: 'retry',
  }
}

function saveFailure(action: string): Copy {
  return {
    title: `Não foi possível ${action}`,
    description:
      'Seus dados continuam nesta tela. Revise as informações e tente novamente.',
    recovery: 'retry',
  }
}

function actionFailure(action: string): Copy {
  return {
    title: `Não foi possível ${action}`,
    description: 'Atualize os dados e tente novamente.',
    recovery: 'retry',
  }
}
