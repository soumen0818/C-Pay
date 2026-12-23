import { useState, useRef, useEffect } from 'react';
import { isValidAccountId } from '../services/blockchain';
import { getUserDisplayName } from '../services/storage';
import { getCPayIdByWallet, formatWalletFingerprint, isValidCPayId, getWalletAddressFromCPayId } from '../utils/cpayId';
import { Logger } from '../utils/logger';

export const useRecipientLookup = (walletAddress: string, isFromQR: boolean) => {
  const [recipientInput, setRecipientInput] = useState<string>('');
  const [recipientAddress, setRecipientAddress] = useState<string>('');
  const [recipientName, setRecipientName] = useState<string>('');
  const [recipientCPayId, setRecipientCPayId] = useState<string>('');
  const [fetchingRecipient, setFetchingRecipient] = useState<boolean>(false);
  const [recipientFetched, setRecipientFetched] = useState<boolean>(false);

  const recipientLookupSeq = useRef<number>(0);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const invalidateLookup = () => {
    recipientLookupSeq.current++;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    return recipientLookupSeq.current;
  };

  useEffect(() => () => { invalidateLookup(); }, []);

  // A review belongs to the exact input revision that produced it.
  const revision = recipientLookupSeq.current;
  const isRecipientCurrent = () =>
    revision === recipientLookupSeq.current && !fetchingRecipient && !!recipientAddress.trim();

  const fetchRecipientName = async (
    address: string,
    options: {
      fallbackName?: string;
    } = {},
    lookupSeq = invalidateLookup()
  ) => {
    const fallbackName = options.fallbackName?.trim() || '';

    if (!address || !isValidAccountId(address) || address === walletAddress) {
      setFetchingRecipient(false);
      setRecipientName('');
      setRecipientCPayId('');
      setRecipientFetched(false);
      return;
    }

    setFetchingRecipient(true);
    try {
      const [name, cpayId] = await Promise.all([
        getUserDisplayName(address),
        getCPayIdByWallet(address),
      ]);

      if (lookupSeq !== recipientLookupSeq.current) {
        return;
      }

      const displayName = name || fallbackName;
      if (displayName) {
        setRecipientName(displayName);
        setRecipientCPayId(cpayId || formatWalletFingerprint(address));
        setRecipientFetched(true);
      } else {
        setRecipientName('');
        setRecipientCPayId(formatWalletFingerprint(address));
        setRecipientFetched(false);
      }
    } catch (error) {
      if (lookupSeq !== recipientLookupSeq.current) return;
      Logger.info('Error fetching recipient name:', error);
      setRecipientName('');
      setRecipientCPayId('');
      setRecipientFetched(false);
    } finally {
      if (lookupSeq === recipientLookupSeq.current) {
        setFetchingRecipient(false);
      }
    }
  };

  const handleAddressChange = (input: string) => {
    const seq = invalidateLookup();
    const value = input.trim();
    const isId = !isFromQR && isValidCPayId(value);
    setRecipientInput(input);
    setRecipientAddress(isId ? '' : input);
    setRecipientName('');
    setRecipientCPayId('');
    setRecipientFetched(false);

    const pending = !isFromQR && (isId || isValidAccountId(value));
    setFetchingRecipient(pending);
    if (!pending) return;

    timer.current = setTimeout(async () => {
      timer.current = null;
      try {
        const address = isId ? await getWalletAddressFromCPayId(value) : value;
        if (seq !== recipientLookupSeq.current || !address) return;
        setRecipientAddress(address);
        await fetchRecipientName(address, {}, seq);
      } catch (error) {
        if (seq === recipientLookupSeq.current) Logger.error('Error looking up C-Pay ID:', error);
      } finally {
        if (seq === recipientLookupSeq.current) setFetchingRecipient(false);
      }
    }, 300);
  };

  const resetRecipient = () => {
    invalidateLookup();
    setFetchingRecipient(false);
    setRecipientInput('');
    setRecipientAddress('');
    setRecipientName('');
    setRecipientCPayId('');
    setRecipientFetched(false);
  };

  return {
    isRecipientCurrent,
    recipientInput,
    setRecipientInput,
    recipientAddress,
    setRecipientAddress,
    recipientName,
    setRecipientName,
    recipientCPayId,
    setRecipientCPayId,
    fetchingRecipient,
    recipientFetched,
    fetchRecipientName,
    handleAddressChange,
    resetRecipient,
  };
};
