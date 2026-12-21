package com.autopartco.backend.core.organization;

public final class StorePermissionCodes {
    public static final String STORE_READ = "STORE_READ";
    public static final String STORE_UPDATE = "STORE_UPDATE";
    public static final String BRANCH_READ = "BRANCH_READ";
    public static final String BRANCH_CREATE = "BRANCH_CREATE";
    public static final String BRANCH_UPDATE = "BRANCH_UPDATE";
    public static final String BRANCH_DELETE = "BRANCH_DELETE";
    public static final String PRODUCT_READ = "PRODUCT_READ";
    public static final String PRODUCT_CREATE = "PRODUCT_CREATE";
    public static final String PRODUCT_UPDATE = "PRODUCT_UPDATE";
    public static final String PRODUCT_PUBLISH = "PRODUCT_PUBLISH";
    public static final String PRODUCT_DELETE = "PRODUCT_DELETE";
    public static final String PRODUCT_IMAGE_MANAGE = "PRODUCT_IMAGE_MANAGE";
    public static final String INVENTORY_ADJUST = "INVENTORY_ADJUST";
    public static final String INVENTORY_TRANSFER = "INVENTORY_TRANSFER";
    public static final String PROMOTION_READ = "PROMOTION_READ";
    public static final String PROMOTION_CREATE = "PROMOTION_CREATE";
    public static final String PROMOTION_UPDATE = "PROMOTION_UPDATE";
    public static final String PROMOTION_DELETE = "PROMOTION_DELETE";
    public static final String ORDER_READ = "ORDER_READ";
    public static final String ORDER_UPDATE = "ORDER_UPDATE";
    public static final String SHIPMENT_UPDATE = "SHIPMENT_UPDATE";
    public static final String COLLABORATOR_READ = "COLLABORATOR_READ";
    public static final String COLLABORATOR_MANAGE = "COLLABORATOR_MANAGE";
    /** Ver reportes e inteligencia comercial del almacén. */
    public static final String ANALYTICS_READ = "ANALYTICS_READ";

    /** Configurar las alertas automáticas del almacén (canales y umbrales); recibir las alertas por correo. */
    public static final String ALERT_MANAGE = "ALERT_MANAGE";

    /** Ver la bandeja de citas de servicio (incluye nombre y teléfono del comprador en citas no canceladas). */
    public static final String BOOKING_READ = "BOOKING_READ";
    /** Confirmar, proponer otra hora, rechazar, cancelar y cerrar citas de servicio. */
    public static final String BOOKING_MANAGE = "BOOKING_MANAGE";

    /** Responder y quitar respuestas a las preguntas de los productos del almacén. */
    public static final String QUESTION_ANSWER = "QUESTION_ANSWER";
    /** Responder y quitar respuestas a las reseñas del almacén y de sus productos. */
    public static final String REVIEW_REPLY = "REVIEW_REPLY";
    /** Crear, editar, desactivar e ilustrar los servicios del almacén. */
    public static final String SERVICE_MANAGE = "SERVICE_MANAGE";
    /** Crear, pausar y cancelar campañas de publicidad (ver sus resultados exige además {@code ANALYTICS_READ}). */
    public static final String AD_MANAGE = "AD_MANAGE";

    private StorePermissionCodes() {
    }
}
