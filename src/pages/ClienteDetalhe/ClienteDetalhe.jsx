import { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppLayout from '../../components/AppLayout';
import { BadgeStatus } from '../../components/Badge';
import { icones } from '../../components/icones';
import styles from './ClienteDetalhe.module.css';
import { buscarCliente, listarVendasDoCliente, formatarCpf, formatarTelefone, formatarMoeda, formatarData } from '../../services/clientes';

// A listagem geral de vendas utiliza id, dataVenda, valorTotal e
// statusVendaSituacao. Algumas respostas antigas do endpoint do cliente
// podem usar aliases diferentes; normalizamos aqui para a tela trabalhar
// sempre com o mesmo formato e nunca montar /vendas/undefined.
function normalizarVendaResumo(venda) {
  const dados = venda?.venda ?? venda ?? {};
  const status = dados.statusVendaSituacao
    ?? dados.statusVenda?.situacao
    ?? dados.statusVenda?.nome
    ?? dados.statusVenda
    ?? dados.situacaoVenda
    ?? dados.situacao
    ?? dados.status
    ?? '';

  return {
    ...dados,
    id: dados.id ?? dados.vendaId ?? dados.idVenda ?? dados.codigoVenda ?? dados.venda?.id ?? null,
    dataVenda: dados.dataVenda ?? dados.dataCriacao ?? dados.createdAt ?? dados.data ?? null,
    valorTotal: dados.valorTotal ?? dados.totalLiquido ?? dados.valorVenda ?? dados.total ?? dados.valor ?? 0,
    statusVendaSituacao: typeof status === 'string' ? status : '',
  };
}

function extrairVendasResposta(resposta) {
  if (Array.isArray(resposta)) return resposta;
  return resposta?.conteudo ?? resposta?.content ?? resposta?.vendas ?? [];
}

function ultimaPagina(resposta, quantidadeRecebida, tamanho) {
  if (typeof resposta?.ultima === 'boolean') return resposta.ultima;
  if (typeof resposta?.last === 'boolean') return resposta.last;
  return quantidadeRecebida < tamanho;
}

export default function ClienteDetalhe() {
  const { id } = useParams();
  const [cliente, setCliente] = useState(null);
  const [vendas, setVendas] = useState([]);
  const [temMais, setTemMais] = useState(false);
  const [paginaVendas, setPaginaVendas] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;

    const carregar = async () => {
      setCarregando(true);
      setErro('');
      setPaginaVendas(0);

      try {
        const [dadosCliente, respostaVendas] = await Promise.all([
          buscarCliente(id),
          listarVendasDoCliente(id, { pagina: 0, tamanho: 20 }),
        ]);

        if (!ativo) return;

        const lista = extrairVendasResposta(respostaVendas).map(normalizarVendaResumo);
        setCliente(dadosCliente);
        setVendas(lista);
        setTemMais(!ultimaPagina(respostaVendas, lista.length, 20));
      } catch (err) {
        console.error('Erro ao carregar detalhes do cliente:', err);
        if (ativo) setErro('Erro ao carregar os detalhes do cliente.');
      } finally {
        if (ativo) setCarregando(false);
      }
    };

    carregar();
    return () => { ativo = false; };
  }, [id]);

  const carregarMais = async () => {
    try {
      const proxima = paginaVendas + 1;
      const resposta = await listarVendasDoCliente(id, { pagina: proxima, tamanho: 20 });
      const novasVendas = extrairVendasResposta(resposta).map(normalizarVendaResumo);
      setVendas((atuais) => [...atuais, ...novasVendas]);
      setTemMais(!ultimaPagina(resposta, novasVendas.length, 20));
      setPaginaVendas(proxima);
    } catch (err) {
      console.error('Erro ao carregar mais vendas do cliente:', err);
    }
  };

  if (carregando) {
    return (
      <AppLayout cabecalho={{ titulo: 'Cliente', esquerda: 'voltar' }}>
        <p className="texto-apoio" style={{padding: '20px'}}>Carregando...</p>
      </AppLayout>
    );
  }

  if (erro || !cliente) {
    return (
      <AppLayout cabecalho={{ titulo: 'Cliente', esquerda: 'voltar' }}>
        <p className="texto-apoio" style={{padding: '20px', color: 'red'}}>{erro || 'Cliente não encontrado'}</p>
      </AppLayout>
    );
  }

  return (
    <AppLayout cabecalho={{ titulo: 'Cliente', esquerda: 'voltar' }}>
      <Link to="/clientes" className={styles.voltar}>
        ‹ Clientes
      </Link>

      <section className={styles.dados}>
        <h2 className={styles.nome}>{cliente.nomeCompleto}</h2>
        <p className={styles.cpf}>CPF {formatarCpf(cliente.cpf)}</p>
        <hr className={styles.divisor} />
        {cliente.telefones?.map((t, index) => (
          <p key={t.id ?? index} className={styles.linha}>
            {formatarTelefone(t.telefone)} · {t.tipoTelefone} {t.principal ? '· principal' : ''}
          </p>
        ))}
        {cliente.enderecos?.length === 0 && <p className={styles.linha}>Nenhum endereço cadastrado.</p>}
        {cliente.enderecos?.map((e, index) => (
          <p key={e.id ?? index} className={styles.linha}>
            {e.logradouro}, {e.numero} {e.complemento ? `- ${e.complemento}` : ''} · {e.bairro}, {e.cidade}
          </p>
        ))}
        <div className={styles.acoes}>
          <Link to={`/clientes/${id}/editar`} className={styles.botaoSecundario}>
            Editar
          </Link>
          <Link to="/vendas/nova" className={styles.botaoPrimario}>
            Nova venda
          </Link>
        </div>
      </section>

      <div className={styles.totais}>
        <div className={styles.total}>
          <span className="rotulo-secao">COMPRAS</span>
          <strong>{cliente.totalCompras ?? vendas.length}</strong>
        </div>
        <div className={styles.total}>
          <span className="rotulo-secao">TOTAL GASTO</span>
          <strong>{formatarMoeda(cliente.totalGasto ?? 0)}</strong>
        </div>
      </div>

      <h3 className="rotulo-secao">HISTÓRICO DE COMPRAS</h3>

      <ul className={styles.vendas}>
        {vendas.length === 0 && <p className="texto-apoio" style={{margin: '10px 0'}}>Nenhuma venda registrada.</p>}
        {vendas.map((v, index) => {
          const conteudo = (
            <>
              <span className={styles.esquerda}>
                <span className={styles.vendaNumero}>Venda #{v.id ?? '—'}</span>
                <span className={styles.vendaData}>{formatarData(v.dataVenda)}</span>
              </span>
              <span className={styles.direita}>
                <span className={styles.vendaValor}>{formatarMoeda(v.valorTotal)}</span>
                {v.statusVendaSituacao && <BadgeStatus status={v.statusVendaSituacao} />}
              </span>
              <img src={icones.chevronDireita} width={7.4} height={12} alt="" />
            </>
          );

          return (
            <li key={v.id ?? `venda-sem-id-${index}`}>
              {v.id != null ? (
                <Link to={`/vendas/${v.id}`} className={styles.venda}>
                  {conteudo}
                </Link>
              ) : (
                <div className={styles.venda} aria-disabled="true" title="A API não retornou o identificador desta venda">
                  {conteudo}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {temMais && (
        <button type="button" className={styles.botaoSecundario} onClick={carregarMais}>
          Carregar mais compras
        </button>
      )}
    </AppLayout>
  );
}
