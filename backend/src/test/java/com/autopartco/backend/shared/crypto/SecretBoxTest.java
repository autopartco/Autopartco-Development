package com.autopartco.backend.shared.crypto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;

import org.junit.jupiter.api.Test;

class SecretBoxTest {
    private static final byte[] SECRET = "usuario:clave-de-la-transportadora".getBytes(StandardCharsets.UTF_8);
    private static final byte[] ROW = "carrier_accounts/42".getBytes(StandardCharsets.UTF_8);
    private static final String V1 = "1:" + randomKey();
    private static final String V2 = "2:" + randomKey();

    private static AesGcmSecretBox box(String current, String previous) {
        return new AesGcmSecretBox(new CryptoProperties(current, previous));
    }

    @Test
    void propertiesNeverPrintTheKeys() {
        String text = new CryptoProperties(V1, null).toString();

        assertThat(text).doesNotContain(V1.substring(2)).contains("<oculta>").contains("<vacía>");
    }

    @Test
    void opensWhatItSealedAndNeverRepeatsTheCiphertext() {
        AesGcmSecretBox box = box(V1, null);

        byte[] first = box.seal("carrier", SECRET, ROW);
        byte[] second = box.seal("carrier", SECRET, ROW);

        assertThat(box.open("carrier", first, ROW)).isEqualTo(SECRET);
        assertThat(first).isNotEqualTo(second);
        assertThat(new String(first, StandardCharsets.ISO_8859_1)).doesNotContain("clave-de-la-transportadora");
        assertThat(AesGcmSecretBox.versionOf(first)).isEqualTo(1);
    }

    @Test
    void anotherAadAnotherPurposeOrAlteredBytesFail() {
        AesGcmSecretBox box = box(V1, null);
        byte[] sealed = box.seal("carrier", SECRET, ROW);

        assertThatThrownBy(() -> box.open("carrier", sealed, "carrier_accounts/43".getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(SecretBoxException.class)
                .hasMessageNotContaining("clave");
        assertThatThrownBy(() -> box.open("erp", sealed, ROW)).isInstanceOf(SecretBoxException.class);

        byte[] altered = sealed.clone();
        altered[altered.length - 1] ^= 1;
        assertThatThrownBy(() -> box.open("carrier", altered, ROW)).isInstanceOf(SecretBoxException.class);

        byte[] otherVersion = sealed.clone();
        otherVersion[0] = 2;
        assertThatThrownBy(() -> box(V1, V2).open("carrier", otherVersion, ROW)).isInstanceOf(SecretBoxException.class);
    }

    @Test
    void afterRotatingItOpensTheOldVersionAndSealsWithTheNewOne() {
        byte[] beforeRotation = box(V1, null).seal("payout", SECRET, ROW);
        AesGcmSecretBox rotated = box(V2, V1);

        assertThat(rotated.open("payout", beforeRotation, ROW)).isEqualTo(SECRET);
        byte[] resealed = rotated.seal("payout", SECRET, ROW);
        assertThat(AesGcmSecretBox.versionOf(resealed)).isEqualTo(2);
        assertThatThrownBy(() -> box(V1, null).open("payout", resealed, ROW))
                .isInstanceOf(SecretBoxException.class)
                .hasMessageContaining("versión");
    }

    @Test
    void withoutAMasterKeyItStartsButRefusesToSeal() {
        AesGcmSecretBox box = box("", null);

        assertThat(box.currentVersion()).isEmpty();
        assertThatThrownBy(() -> box.seal("carrier", SECRET, ROW))
                .isInstanceOf(SecretBoxException.class)
                .hasMessageContaining("APP_MASTER_KEY");
    }

    @Test
    void rejectsMalformedKeysAndPurposes() {
        assertThatThrownBy(() -> box("sin-version", null)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> box("1:" + Base64.getEncoder().encodeToString(new byte[16]), null))
                .hasMessageContaining("32 bytes");
        assertThatThrownBy(() -> box(V1, "1:" + randomKey())).hasMessageContaining("otra versión");
        assertThatThrownBy(() -> box(V1, null).seal("Carrier Key", SECRET, ROW))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private static String randomKey() {
        byte[] key = new byte[32];
        new SecureRandom().nextBytes(key);
        return Base64.getEncoder().encodeToString(key);
    }
}
