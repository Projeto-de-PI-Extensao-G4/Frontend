import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import AppLayout from '../../components/AppLayout';
import Botao from '../../components/Botao';
import { BadgeStatus } from '../../components/Badge';
import FolhaInferior from '../../components/FolhaInferior';
import { enviarComprovantePdf } from '../../components/comprovante/gerarComprovantePdf';
import calendarioPequeno from '../../assets/icons/calendario-pequeno.svg';
import parcelaPaga from '../../assets/icons/parcela-paga.svg';
import parcelaAberta from '../../assets/icons/parcela-aberta.svg';
import parcelaAguardando from '../../assets/icons/parcela-aguardando.svg';
import registrarPagamento from '../../assets/icons/registrar-pagamento.svg';
import registrarPagamentoInativo from '../../assets/icons/registrar-pagamento-inativo.svg';
import styles from './VendaDetalhe.module.css';

import { buscarVenda, pagarParcela as pagarParcelaAPI, quitarVenda as quitarVendaAPI, cancelarVenda as cancelarVendaAPI } from '../../services/vendas';

// IDs mockados
const FORMAS_PAGAMENTO = [
  { id: 1, nome: 'PIX' },
  { id: 2, nome: 'Cartão de crédito' }
];
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const moeda = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function formatarDataHora(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()} — ${d.getHours()}h${String(
    d.getMinutes(),
  ).padStart(2, '0')}`;
}

function formatarData(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function valorNumerico(...valores) {
  const valor = valores.find((v) => v !== undefined && v !== null && v !== '');
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : 0;
}

function textoStatus(valor) {
  if (typeof valor === 'string') return valor;
  return valor?.situacao ?? valor?.nome ?? valor?.status ?? '';
}

function normalizarStatusParcela(parcela) {
  const bruto = textoStatus(
    parcela.statusExibicao
      ?? parcela.statusPagamentoSituacao
      ?? parcela.statusPagamento
      ?? parcela.situacaoPagamento
      ?? parcela.status,
  ).toUpperCase();

  if (['PAGA', 'PAGO'].includes(bruto) || parcela.dataPagamento) return 'PAGA';
  if (['CANCELADA', 'CANCELADO'].includes(bruto)) return 'CANCELADA';
  if (['ABERTA', 'PENDENTE', 'ATRASADA', 'ATRASADO', 'AGUARDANDO'].includes(bruto)) return 'ABERTA';
  return bruto || 'ABERTA';
}

// Padroniza aliases usuais do DTO antes de a tela consumir a resposta.
// Isso tambem permite lidar com a resposta embrulhada em { venda: {...} }.
function normalizarVendaDetalhe(resposta, idRota) {
  const dados = resposta?.venda ?? resposta?.data?.venda ?? resposta?.data ?? resposta ?? {};
  const itensOriginais = dados.itens ?? dados.itensVenda ?? dados.produtos ?? [];
  const parcelasOriginais = dados.parcelas ?? dados.parcelamentos ?? dados.parcelamento ?? [];
  const itens = Array.isArray(itensOriginais) ? itensOriginais : [];
  const parcelas = (Array.isArray(parcelasOriginais) ? parcelasOriginais : []).map((p) => ({
    ...p,
    id: p.id ?? p.parcelaId ?? p.idParcela,
    numeroParcela: p.numeroParcela ?? p.numero ?? p.parcela,
    valorParcela: valorNumerico(p.valorParcela, p.valor, p.valorTotal),
    dataVencimento: p.dataVencimento ?? p.vencimento,
    dataPagamento: p.dataPagamento ?? p.pagoEm,
    formaPagamentoNome: p.formaPagamentoNome ?? p.formaPagamento?.nome ?? (typeof p.formaPagamento === 'string' ? p.formaPagamento : ''),
    statusExibicao: normalizarStatusParcela(p),
  }));

  const statusVenda = textoStatus(
    dados.statusVendaSituacao ?? dados.statusVenda ?? dados.situacaoVenda ?? dados.status,
  );
  const valorTotal = valorNumerico(dados.valorTotal, dados.totalLiquido, dados.valorVenda, dados.total, dados.valor);
  const valorPagoInformado = dados.valorPago ?? dados.totalPago;
  const valorPago = valorPagoInformado == null
    ? parcelas.filter((p) => p.statusExibicao === 'PAGA').reduce((soma, p) => soma + p.valorParcela, 0)
    : valorNumerico(valorPagoInformado);
  const valorRestante = dados.valorRestante ?? dados.saldoRestante;

  return {
    ...dados,
    id: dados.id ?? dados.vendaId ?? dados.idVenda ?? Number(idRota),
    clienteNome: dados.clienteNome ?? dados.nomeCliente ?? dados.cliente?.nomeCompleto ?? dados.cliente?.nome ?? '',
    dataVenda: dados.dataVenda ?? dados.dataCriacao ?? dados.createdAt ?? dados.data,
    valorTotal,
    statusVendaSituacao: statusVenda,
    qtdParcelas: dados.qtdParcelas ?? dados.quantidadeParcelas ?? parcelas.length,
    valorPago,
    valorRestante: valorRestante == null ? Math.max(valorTotal - valorPago, 0) : valorNumerico(valorRestante),
    motivoCancelamento: dados.motivoCancelamento ?? dados.motivoCancelamentoVenda ?? '',
    itens: itens.map((item) => ({
      ...item,
      id: item.id ?? item.itemVendaId ?? item.idItem,
      produtoNome: item.produtoNome ?? item.nomeProduto ?? item.produto?.nome ?? item.nome ?? '',
      quantidade: valorNumerico(item.quantidade, item.qtd),
      precoUnitario: valorNumerico(item.precoUnitario, item.preco, item.valorUnitario),
      subtotal: valorNumerico(item.subtotal, item.valorSubtotal),
    })),
    parcelas,
  };
}

export default function VendaDetalhe() {
  const { id } = useParams();
  const [venda, setVenda] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  const [folha, setFolha] = useState(null); // { tipo: 'pagar' | 'quitar' | 'cancelar' | 'comprovante', parcelaId? }
  const [copiado, setCopiado] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);

  const carregarVenda = async () => {
    if (!id || !/^\d+$/.test(id)) {
      setVenda(null);
      setErro('Identificador da venda inválido. Volte ao histórico e selecione uma venda novamente.');
      setCarregando(false);
      return;
    }

    try {
      setErro('');
      const data = await buscarVenda(id);
      setVenda(normalizarVendaDetalhe(data, id));
    } catch (err) {
      console.error(`Erro ao carregar venda ${id}:`, err);
      setVenda(null);
      setErro(err?.response?.data?.mensagem || 'Erro ao carregar os detalhes da venda.');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    setCarregando(true);
    carregarVenda();
    // carregarVenda depende somente do id da rota.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fecharFolha = () => setFolha(null);

  const pagarParcela = async (parcelaId, formaPagamentoId) => {
    try {
      await pagarParcelaAPI(venda.id, parcelaId, formaPagamentoId);
      await carregarVenda();
      fecharFolha();
    } catch (err) {
      alert(err?.response?.data?.mensagem || 'Erro ao registrar pagamento.');
    }
  };

  const quitarSaldo = async (formaPagamentoId) => {
    try {
      await quitarVendaAPI(venda.id, formaPagamentoId);
      await carregarVenda();
      fecharFolha();
    } catch (err) {
      alert(err?.response?.data?.mensagem || 'Erro ao quitar saldo.');
    }
  };

  const confirmarCancelamento = async (motivo) => {
    try {
      await cancelarVendaAPI(venda.id, motivo);
      await carregarVenda();
      fecharFolha();
    } catch (err) {
      alert(err?.response?.data?.mensagem || 'Erro ao cancelar venda.');
    }
  };

  const gerarReciboPdf = async () => {
    if (gerandoPdf) return;
    setGerandoPdf(true);
    try {
      await enviarComprovantePdf(venda);
      fecharFolha();
    } catch (err) {
      console.error(err);
      alert('Erro ao gerar comprovante.');
    } finally {
      setGerandoPdf(false);
    }
  };

  const copiarPix = () => {
    // Chave PIX fictícia para o MVP
    navigator.clipboard.writeText('00.000.000/0001-00');
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  if (carregando) {
    return (
      <AppLayout cabecalho={{ titulo: 'Venda', esquerda: 'voltar' }} semBarra>
        <p className="texto-apoio" style={{padding: '20px'}}>Carregando...</p>
      </AppLayout>
    );
  }

  if (erro || !venda) {
    return (
      <AppLayout cabecalho={{ titulo: 'Venda', esquerda: 'voltar' }} semBarra>
        <p className="texto-apoio" style={{padding: '20px', color: 'red'}}>{erro || 'Venda não encontrada.'}</p>
      </AppLayout>
    );
  }

  const cancelada = venda.statusVendaSituacao === 'CANCELADA';
  const parcelas = venda.parcelas || [];
  const pagas = parcelas.filter((p) => p.statusExibicao === 'PAGA').length;
  const saldo = venda.valorRestante || 0;

  return (
    <AppLayout cabecalho={{ titulo: `Venda #${venda.id}`, esquerda: 'voltar' }} semBarra>
      <section className={styles.cabecalho}>
        <div className={styles.infosBase}>
          <div className={styles.infoPessoa}>
            <span className="rotulo-secao">CLIENTE</span>
            <p className={styles.clienteNome}>{venda.clienteNome}</p>
            <p className={styles.dataVenda}>
              <img src={calendarioPequeno} width={10} height={11.11} alt="" />
              {formatarDataHora(venda.dataVenda)}
            </p>
          </div>
          <div className={styles.infoValor}>
            <strong className={styles.valorTotal}>{moeda(venda.valorTotal)}</strong>
            <BadgeStatus status={venda.statusVendaSituacao} />
          </div>
        </div>

        {!cancelada && (
          <div className={styles.acoesBase}>
            <Botao onClick={() => setFolha({ tipo: 'comprovante' })}>Gerar Comprovante</Botao>
            <Botao variante="secundario" onClick={() => setFolha({ tipo: 'cancelar' })}>
              Cancelar venda
            </Botao>
          </div>
        )}
      </section>

      {cancelada && (
        <section className={styles.avisoCancelamento}>
          <p className={styles.avisoCancelamentoTitulo}>Venda Cancelada</p>
          <p>{venda.motivoCancelamento || 'Nenhum motivo informado.'}</p>
        </section>
      )}

      <div className={styles.detalhes}>
        <section>
          <div className={styles.blocoTitulo}>
            <h2 className="rotulo-secao">PRODUTOS ({venda.itens?.length || 0})</h2>
            <strong className={styles.blocoValor}>{moeda(venda.valorTotal)}</strong>
          </div>
          <ul className={styles.itens}>
            {venda.itens?.map((i, index) => (
              <li key={i.id ?? `${i.produtoNome}-${index}`} className={styles.item}>
                <span className={styles.itemNome}>
                  {i.quantidade}x {i.produtoNome}
                </span>
                <span className={styles.itemValor}>{moeda(i.subtotal || (i.quantidade * i.precoUnitario))}</span>
              </li>
            ))}
            {venda.itens?.length === 0 && <li className="texto-apoio">Nenhum produto associado a esta venda.</li>}
          </ul>
        </section>

        <section>
          <div className={styles.blocoTitulo}>
            <h2 className="rotulo-secao">
              PAGAMENTO ({pagas}/{venda.qtdParcelas})
            </h2>
            <strong className={styles.blocoValor}>{moeda(venda.valorPago)}</strong>
          </div>

          <ul className={styles.parcelas}>
            {parcelas.map((p, index) => {
              const paga = p.statusExibicao === 'PAGA';
              const aberta = p.statusExibicao === 'ABERTA';

              let iconeStatus = parcelaAguardando;
              let iconeClasse = styles.parcelaIcone;
              if (paga) {
                iconeStatus = parcelaPaga;
                iconeClasse = '';
              } else if (aberta) {
                iconeStatus = parcelaAberta;
              }

              return (
                <li key={p.id ?? `${p.numeroParcela}-${index}`} className={`${styles.parcela} ${paga ? styles.parcelaPaga : ''}`}>
                  <div className={styles.parcelaEsquerda}>
                    <img src={iconeStatus} width={24} height={24} alt="" className={iconeClasse} />
                    <div className={styles.parcelaInfo}>
                      <span className={styles.parcelaTitulo}>Parcela {p.numeroParcela}</span>
                      <span className={styles.parcelaSub}>
                        {paga
                          ? `Pago em ${formatarData(p.dataPagamento)} • ${p.formaPagamentoNome}`
                          : `Vence ${formatarData(p.dataVencimento)}`}
                      </span>
                    </div>
                  </div>
                  <div className={styles.parcelaDireita}>
                    <strong className={styles.parcelaValor}>{moeda(p.valorParcela)}</strong>
                    {!cancelada && (
                      <button
                        type="button"
                        className={styles.botaoRegistrarPagamento}
                        aria-label={paga ? 'Pagamento já registrado' : `Registrar pagamento parcela ${p.numeroParcela}`}
                        disabled={!aberta || p.id == null}
                        onClick={() => setFolha({ tipo: 'pagar', parcelaId: p.id })}
                      >
                        <img
                          src={aberta ? registrarPagamento : registrarPagamentoInativo}
                          width={24}
                          height={24}
                          alt=""
                        />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {!cancelada && saldo > 0 && (
        <div className={styles.quitar}>
          <div className={styles.quitarInfo}>
            <span className={styles.quitarRotulo}>Saldo restante</span>
            <strong className={styles.quitarValor}>{moeda(saldo)}</strong>
          </div>
          <Botao larguraTotal={false} onClick={() => setFolha({ tipo: 'quitar' })}>Quitar Saldo</Botao>
        </div>
      )}

      {/* Folha de Registrar Pagamento */}
      <FolhaInferior
        aberta={folha?.tipo === 'pagar'}
        onFechar={fecharFolha}
        titulo={
          folha?.parcelaId
            ? `Registrar pagamento da Parcela ${
                parcelas.find((p) => p.id === folha.parcelaId)?.numeroParcela
              }`
            : ''
        }
      >
        <p className="texto-apoio">
          Confirmar o recebimento de{' '}
          <strong>{moeda(parcelas.find((p) => p.id === folha?.parcelaId)?.valorParcela)}</strong>?
        </p>
        <div className={styles.botoesFolhaSecundarios}>
          {FORMAS_PAGAMENTO.map((f) => (
            <Botao key={f.id} onClick={() => pagarParcela(folha.parcelaId, f.id)}>
              {f.nome}
            </Botao>
          ))}
        </div>
      </FolhaInferior>

      {/* Folha de Quitar Saldo */}
      <FolhaInferior aberta={folha?.tipo === 'quitar'} onFechar={fecharFolha} titulo="Quitar saldo devedor?">
        <p className="texto-apoio">
          Isso marcará todas as <strong>{venda?.qtdParcelas - pagas} parcelas abertas</strong>{' '}
          como pagas no valor total de <strong>{moeda(saldo)}</strong>.
        </p>
        <div className={styles.botoesFolhaSecundarios}>
          {FORMAS_PAGAMENTO.map((f) => (
            <Botao key={f.id} onClick={() => quitarSaldo(f.id)}>
              {f.nome}
            </Botao>
          ))}
        </div>
      </FolhaInferior>

      {/* Folha de Cancelamento */}
      <FolhaInferior aberta={folha?.tipo === 'cancelar'} onFechar={fecharFolha} titulo="Tem certeza?">
        <p className="texto-apoio">
          O cancelamento é irreversível e o valor da venda não contará mais no faturamento. O saldo que já foi recebido
          ({moeda(venda?.valorPago)}) deve ser estornado manualmente ao cliente.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            confirmarCancelamento(e.target.motivo.value);
          }}
        >
          <textarea name="motivo" className={styles.textareaMotivo} rows={4} placeholder="Motivo do cancelamento..." required />
          <div className={styles.botoesFolhaSecundarios} style={{ marginTop: 16 }}>
            <Botao type="submit" variante="destrutivo">
              Cancelar venda
            </Botao>
            <Botao variante="secundario" onClick={fecharFolha}>
              Manter venda
            </Botao>
          </div>
        </form>
      </FolhaInferior>

      {/* Folha de Comprovante */}
      <FolhaInferior aberta={folha?.tipo === 'comprovante'} onFechar={fecharFolha} titulo="Gerar comprovante">
        <p className="texto-apoio">
          O comprovante conterá todos os detalhes desta venda, status das parcelas e um QR Code PIX para cobrança do
          saldo ({moeda(saldo)}).
        </p>
        {saldo > 0 && (
          <div className={styles.pix}>
            <p className={styles.pixTitulo}>CHAVE PIX CNPJ</p>
            <div className={styles.pixChave}>
              <strong>00.000.000/0001-00</strong>
              <button
                type="button"
                className={`${styles.pixBotaoCopiar} ${copiado ? styles.copiado : ''}`}
                onClick={copiarPix}
              >
                {copiado ? 'Copiado!' : 'Copiar'}
              </button>
            </div>
            <p className="texto-apoio">
              Em breve esta chave e outras opções de pagamento poderão ser gerenciadas no seu Perfil.
            </p>
          </div>
        )}
        <div className={styles.botoesFolhaSecundarios} style={{ marginTop: 24 }}>
          <Botao onClick={gerarReciboPdf} disabled={gerandoPdf}>
            {gerandoPdf ? 'Gerando PDF...' : 'Gerar e Enviar PDF'}
          </Botao>
        </div>
      </FolhaInferior>
    </AppLayout>
  );
}
