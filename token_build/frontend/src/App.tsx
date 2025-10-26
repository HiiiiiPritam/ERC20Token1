import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  BrowserProvider,
  Contract,
  JsonRpcProvider,
  formatUnits,
  getAddress,
  parseUnits,
} from "ethers";
import "./App.css";
import { MY_TOKEN_ABI } from "./abi/myToken";

type Banner = {
  type: "info" | "error" | "success";
  message: string;
};

type TokenMeta = {
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: string;
};

const RAW_CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS?.trim() ?? "";
const TARGET_CHAIN_ID_ENV = import.meta.env.VITE_TARGET_CHAIN_ID?.trim();
const READONLY_RPC_URL = import.meta.env.VITE_PUBLIC_RPC_URL?.trim() ?? "";

const parseChainId = (value?: string) => {
  if (!value) return undefined;
  try {
    return Number(BigInt(value));
  } catch {
    const decimal = Number.parseInt(value, 10);
    return Number.isNaN(decimal) ? undefined : decimal;
  }
};

const TARGET_CHAIN_ID = parseChainId(TARGET_CHAIN_ID_ENV);

const CHAIN_NAMES: Record<number, string> = {
  1: "Ethereum Mainnet",
  5: "Goerli",
  10: "Optimism",
  8453: "Base",
  84532: "Base Sepolia",
  11155111: "Sepolia",
};

const getFriendlyChainName = (id?: number) => {
  if (!id) return "Unknown Network";
  return CHAIN_NAMES[id] ?? `Chain ${id}`;
};

const getErrorMessage = (err: unknown) => {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Unexpected error";
};

function App() {
  const [browserProvider, setBrowserProvider] = useState<BrowserProvider | null>(
    null,
  );
  const [userAddress, setUserAddress] = useState<string>("");
  const [chainId, setChainId] = useState<number>();
  const [tokenMeta, setTokenMeta] = useState<TokenMeta | null>(null);
  const [balance, setBalance] = useState<string>("");
  const [transferTo, setTransferTo] = useState<string>("");
  const [transferAmount, setTransferAmount] = useState<string>("");
  const [txPending, setTxPending] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [watchPending, setWatchPending] = useState(false);

  const parsedContractAddress = useMemo(() => {
    if (!RAW_CONTRACT_ADDRESS) {
      return "";
    }
    try {
      return getAddress(RAW_CONTRACT_ADDRESS);
    } catch {
      return "";
    }
  }, [RAW_CONTRACT_ADDRESS]);

  const contractAddressError =
    RAW_CONTRACT_ADDRESS && !parsedContractAddress
      ? "Invalid contract address provided in VITE_CONTRACT_ADDRESS."
      : "";

  const readProvider = useMemo(() => {
    if (browserProvider) return browserProvider;
    if (READONLY_RPC_URL) return new JsonRpcProvider(READONLY_RPC_URL);
    return null;
  }, [browserProvider, READONLY_RPC_URL]);

  const showBanner = useCallback((type: Banner["type"], message: string) => {
    setBanner({ type, message });
  }, []);

  useEffect(() => {
    if (!window.ethereum) {
      return;
    }

    const provider = new BrowserProvider(window.ethereum);
    setBrowserProvider(provider);

    const syncAccounts = async () => {
      try {
        const accounts = await provider.listAccounts();
        if (accounts.length && accounts[0]) {
          setUserAddress(accounts[0].address);
        }
      } catch (err) {
        console.error("Unable to read accounts", err);
      }
    };

    const syncNetwork = async () => {
      try {
        const network = await provider.getNetwork();
        setChainId(Number(network.chainId));
      } catch (err) {
        console.error("Unable to read network", err);
      }
    };

    const handleAccountsChanged = (accounts: unknown) => {
      if (Array.isArray(accounts) && typeof accounts[0] === "string") {
        setUserAddress(accounts[0]);
        return;
      }
      setUserAddress("");
    };

    const handleChainChanged = (nextChainId: unknown) => {
      try {
        if (typeof nextChainId === "string") {
          setChainId(Number(BigInt(nextChainId)));
          return;
        }
        if (typeof nextChainId === "number") {
          setChainId(nextChainId);
          return;
        }
        setChainId(undefined);
      } catch {
        setChainId(undefined);
      }
    };

    window.ethereum.on?.("accountsChanged", handleAccountsChanged);
    window.ethereum.on?.("chainChanged", handleChainChanged);

    syncAccounts();
    syncNetwork();

    return () => {
      window.ethereum?.removeListener?.("accountsChanged", handleAccountsChanged);
      window.ethereum?.removeListener?.("chainChanged", handleChainChanged);
    };
  }, []);

  useEffect(() => {
    if (!readProvider || !parsedContractAddress) {
      return;
    }

    let isMounted = true;
    const contract = new Contract(
      parsedContractAddress,
      MY_TOKEN_ABI,
      readProvider,
    );

    (async () => {
      try {
        const [name, symbol, decimals, totalSupply] = await Promise.all([
          contract.name(),
          contract.symbol(),
          contract.decimals(),
          contract.totalSupply(),
        ]);

        if (!isMounted) return;
        setTokenMeta({
          name,
          symbol,
          decimals: Number(decimals),
          totalSupply: formatUnits(totalSupply, Number(decimals)),
        });
      } catch (err) {
        if (!isMounted) return;
        console.error("Unable to load token metadata", err);
        showBanner("error", "Unable to load token metadata. Check RPC/network.");
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [parsedContractAddress, readProvider, showBanner]);

  const refreshBalance = useCallback(async () => {
    if (!readProvider || !parsedContractAddress || !userAddress) {
      setBalance("");
      return;
    }

    try {
      const contract = new Contract(
        parsedContractAddress,
        MY_TOKEN_ABI,
        readProvider,
      );
      const decimals = tokenMeta?.decimals ?? 18;
      const value = await contract.balanceOf(userAddress);
      setBalance(formatUnits(value, decimals));
    } catch (err) {
      console.error("Unable to fetch balance", err);
    }
  }, [parsedContractAddress, readProvider, tokenMeta?.decimals, userAddress]);

  useEffect(() => {
    refreshBalance();
  }, [refreshBalance]);

  const isWrongNetwork =
    Boolean(TARGET_CHAIN_ID) &&
    Boolean(chainId) &&
    TARGET_CHAIN_ID !== undefined &&
    chainId !== undefined &&
    TARGET_CHAIN_ID !== chainId;

  const connectWallet = useCallback(async () => {
    if (!window.ethereum) {
      showBanner(
        "error",
        "No injected wallet found. Install MetaMask or use a compatible wallet.",
      );
      return;
    }

    try {
      const provider = browserProvider ?? new BrowserProvider(window.ethereum);
      setBrowserProvider(provider);
      await provider.send("eth_requestAccounts", []);
      const accounts = await provider.listAccounts();
      if (accounts.length) {
        setUserAddress(accounts[0].address);
      }
      const network = await provider.getNetwork();
      setChainId(Number(network.chainId));
      showBanner("success", "Wallet connected.");
    } catch (err) {
      console.error(err);
      showBanner("error", getErrorMessage(err));
    }
  }, [browserProvider, showBanner]);

  const handleTransfer = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!browserProvider) {
        showBanner("error", "Connect your wallet to send tokens.");
        return;
      }
      if (!parsedContractAddress) {
        showBanner("error", "Contract address is missing or invalid.");
        return;
      }
      if (!transferAmount || Number(transferAmount) <= 0) {
        showBanner("error", "Enter a token amount greater than zero.");
        return;
      }

      let recipient: string;
      try {
        recipient = getAddress(transferTo);
      } catch {
        showBanner("error", "Enter a valid recipient address.");
        return;
      }

      try {
        setTxPending(true);
        const signer = await browserProvider.getSigner();
        const contract = new Contract(parsedContractAddress, MY_TOKEN_ABI, signer);
        const decimals = tokenMeta?.decimals ?? 18;
        const value = parseUnits(transferAmount, decimals);
        const tx = await contract.transfer(recipient, value);
        showBanner("info", `Transaction submitted: ${tx.hash}`);
        await tx.wait();
        setTransferAmount("");
        await refreshBalance();
        showBanner("success", "Transfer confirmed.");
      } catch (err) {
        console.error(err);
        showBanner("error", getErrorMessage(err));
      } finally {
        setTxPending(false);
      }
    },
    [
      browserProvider,
      parsedContractAddress,
      refreshBalance,
      showBanner,
      tokenMeta?.decimals,
      transferAmount,
      transferTo,
    ],
  );

  const formattedAddress = userAddress
    ? `${userAddress.slice(0, 6)}...${userAddress.slice(-4)}`
    : "Not connected";

  const addTokenToWallet = useCallback(async () => {
    if (!window.ethereum) {
      showBanner(
        "error",
        "No injected wallet detected. Install MetaMask or a compatible wallet first.",
      );
      return;
    }
    if (!parsedContractAddress || !tokenMeta) {
      showBanner("error", "Token metadata not loaded yet.");
      return;
    }

    try {
      setWatchPending(true);
      const result = await window.ethereum.request?.({
        method: "wallet_watchAsset",
        params: {
          type: "ERC20",
          options: {
            address: parsedContractAddress,
            symbol: tokenMeta.symbol || "MTK",
            decimals: tokenMeta.decimals ?? 18,
          },
        },
      });

      if (result) {
        showBanner("success", `${tokenMeta.symbol} added to your wallet.`);
      } else {
        showBanner("info", "Token request dismissed in wallet.");
      }
    } catch (err) {
      console.error("wallet_watchAsset failed", err);
      showBanner("error", getErrorMessage(err));
    } finally {
      setWatchPending(false);
    }
  }, [parsedContractAddress, showBanner, tokenMeta]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1>MyToken Dashboard</h1>
          <p className="subtitle">
            Interact with the deployed ERC-20 contract directly from your browser.
          </p>
        </div>
        <button className="primary-btn" onClick={connectWallet}>
          {userAddress ? "Reconnect Wallet" : "Connect Wallet"}
        </button>
      </header>

      {banner && (
        <div className={`banner banner-${banner.type}`}>{banner.message}</div>
      )}

      {contractAddressError && (
        <div className="banner banner-error">{contractAddressError}</div>
      )}

      {isWrongNetwork && (
        <div className="banner banner-error">
          You are connected to {getFriendlyChainName(chainId)} (chain ID {chainId}).
          Switch to {getFriendlyChainName(TARGET_CHAIN_ID)} (chain ID{" "}
          {TARGET_CHAIN_ID}) to interact with this contract.
        </div>
      )}

      <section className="panel">
        <h2>Connection</h2>
        <div className="panel-grid">
          <div>
            <span className="label">Wallet</span>
            <p className="value">{formattedAddress}</p>
          </div>
          <div>
            <span className="label">Network</span>
            <p className="value">
              {chainId ? `${getFriendlyChainName(chainId)} (#${chainId})` : "N/A"}
            </p>
          </div>
          <div>
            <span className="label">Contract</span>
            <p className="value mono">
              {parsedContractAddress || "Set VITE_CONTRACT_ADDRESS"}
            </p>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Token overview</h2>
          <button
            className="ghost-btn"
            type="button"
            onClick={addTokenToWallet}
            disabled={!tokenMeta || watchPending}
            title="Adds the MTK metadata to MetaMask so transfers show the proper symbol."
          >
            {watchPending ? "Adding..." : "Add to wallet"}
          </button>
        </div>
        {tokenMeta ? (
          <div className="panel-grid">
            <div>
              <span className="label">Name</span>
              <p className="value">{tokenMeta.name}</p>
            </div>
            <div>
              <span className="label">Symbol</span>
              <p className="value">{tokenMeta.symbol}</p>
            </div>
            <div>
              <span className="label">Decimals</span>
              <p className="value">{tokenMeta.decimals}</p>
            </div>
            <div>
              <span className="label">Total supply</span>
              <p className="value">
                {Number(tokenMeta.totalSupply).toLocaleString(undefined, {
                  maximumFractionDigits: 4,
                })}{" "}
                {tokenMeta.symbol}
              </p>
            </div>
          </div>
        ) : (
          <p>Token metadata will appear once the RPC connection succeeds.</p>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Your wallet</h2>
          <button className="ghost-btn" onClick={refreshBalance}>
            Refresh balance
          </button>
        </div>
        {userAddress ? (
          <div className="panel-grid">
            <div>
              <span className="label">Balance</span>
              <p className="value">
                {balance
                  ? `${balance} ${tokenMeta?.symbol ?? "MTK"}`
                  : "Fetching..."}
              </p>
            </div>
          </div>
        ) : (
          <p>Connect your wallet to load balances.</p>
        )}
      </section>

      <section className="panel">
        <h2>Send tokens</h2>
        <form className="form" onSubmit={handleTransfer}>
          <label>
            <span className="label">Recipient address</span>
            <input
              type="text"
              value={transferTo}
              onChange={(event) => setTransferTo(event.target.value)}
              placeholder="0x..."
              autoComplete="off"
            />
          </label>
          <label>
            <span className="label">Amount</span>
            <input
              type="number"
              min="0"
              step="any"
              value={transferAmount}
              onChange={(event) => setTransferAmount(event.target.value)}
              placeholder="10.5"
            />
          </label>
          <button
            type="submit"
            className="primary-btn"
            disabled={txPending || !userAddress}
          >
            {txPending ? "Sending..." : "Send tokens"}
          </button>
        </form>
        {!userAddress && (
          <p className="helper-text">Connect your wallet to submit transfers.</p>
        )}
      </section>
    </div>
  );
}

export default App;
