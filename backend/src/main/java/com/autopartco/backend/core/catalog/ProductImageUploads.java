package com.autopartco.backend.core.catalog;

import java.util.List;
import java.util.UUID;
import java.util.function.Function;

import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import com.autopartco.backend.core.catalog.ProductImages.StagedImage;

/**
 * Sube las imágenes a Storage antes de abrir la transacción y ejecuta la escritura dentro de ella; si la escritura (o
 * el commit) falla, descarta lo subido. Llamar sin transacción activa: dentro de una, la subida volvería a ocurrir con
 * la conexión de BD tomada.
 */
@Service
public class ProductImageUploads {
    private final ProductImages productImages;
    private final TransactionTemplate transactionTemplate;

    public ProductImageUploads(ProductImages productImages, PlatformTransactionManager transactionManager) {
        this.productImages = productImages;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
    }

    public <T> T withImages(UUID folderId, List<MultipartFile> files, Function<List<StagedImage>, T> write) {
        List<StagedImage> staged = files == null || files.isEmpty() ? List.of() : productImages.stage(folderId, files);
        try {
            return transactionTemplate.execute(status -> write.apply(staged));
        } catch (RuntimeException exception) {
            productImages.discard(staged);
            throw exception;
        }
    }

    public <T> T withImage(UUID folderId, MultipartFile file, Function<StagedImage, T> write) {
        StagedImage staged = productImages.stageOne(folderId, file);
        try {
            return transactionTemplate.execute(status -> write.apply(staged));
        } catch (RuntimeException exception) {
            productImages.discard(List.of(staged));
            throw exception;
        }
    }
}
