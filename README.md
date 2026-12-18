# Portal B2B — Business Management Platform

Plataforma web B2B desarrollada para digitalizar y centralizar la gestión comercial entre una empresa y sus clientes.

El sistema permite administrar empresas, usuarios, catálogos de productos y pedidos desde una única plataforma. Incluye un entorno de administración y un portal para clientes, con generación automática de documentos PDF y notificaciones por correo electrónico.

El proyecto fue construido utilizando una arquitectura serverless sobre AWS, con un frontend desacoplado del backend y una base de datos relacional PostgreSQL.

## Objetivos del proyecto

- Digitalizar el proceso de gestión de pedidos comerciales.
- Centralizar la administración de empresas, clientes y productos.
- Proporcionar a los clientes un catálogo digital y un sistema de pedidos.
- Automatizar la generación y distribución de documentos comerciales.
- Construir una infraestructura cloud reproducible mediante código.

## Funcionalidades principales

### Portal de clientes
- Autenticación de usuarios.
- Acceso a catálogos de productos.
- Consulta y selección de productos y variantes.
- Gestión del carrito de compras.
- Generación y envío de pedidos.

### Panel administrativo
- Gestión de empresas y clientes.
- Administración de usuarios.
- Gestión de productos y catálogos.
- Consulta y administración de pedidos.
- Generación de documentos PDF.
- Seguimiento de eventos relacionados con los correos electrónicos enviados.

### Automatización
- Generación de comprobantes PDF mediante Python y ReportLab.
- Envío de pedidos por correo electrónico utilizando Amazon SES.
- Registro y seguimiento de eventos de correo mediante Amazon SNS y PostgreSQL.

## Arquitectura

La solución utiliza una arquitectura serverless con servicios administrados de AWS.

```mermaid
flowchart TB
    U[Usuarios y Administradores]
    FE[Frontend React + Vite]
    C[Amazon Cognito]
    API[Amazon API Gateway]
    L[AWS Lambda - Python]
    DB[(PostgreSQL - Supabase)]
    SES[Amazon SES]
    SNS[Amazon SNS]
    CW[Amazon CloudWatch]

    U --> FE
    FE <--> C
    FE --> API
    API --> L
    L <--> DB
    L --> SES
    SES --> SNS
    SNS --> L
    L --> CW
```

### Flujo general

1. Los usuarios interactúan con la aplicación mediante el frontend desarrollado en React.
2. Amazon Cognito gestiona la autenticación.
3. Las solicitudes del frontend llegan al backend mediante Amazon API Gateway.
4. AWS Lambda ejecuta la lógica de negocio utilizando Python.
5. Las funciones Lambda consultan y modifican la información almacenada en PostgreSQL.
6. Amazon SES gestiona el envío de documentos y comunicaciones.
7. Amazon SNS permite distribuir eventos relacionados con los correos electrónicos.
8. CloudWatch proporciona registros para supervisar y diagnosticar la ejecución de los servicios.

## Stack tecnológico

| Área | Tecnología |
|---|---|
| Frontend | React, JavaScript, Vite |
| Backend | Python |
| Arquitectura | Serverless |
| Funciones backend | AWS Lambda |
| API | Amazon API Gateway |
| Autenticación | Amazon Cognito |
| Base de datos | PostgreSQL / Supabase |
| Correo electrónico | Amazon SES |
| Eventos | Amazon SNS |
| Monitoreo | Amazon CloudWatch |
| Infraestructura como código | Terraform |
| Región AWS | sa-east-1 |

## Decisiones de arquitectura

**Arquitectura serverless**

Se eligió AWS Lambda para ejecutar la lógica del backend bajo demanda, evitando administrar servidores permanentes y aprovechando el escalado administrado de AWS.

**Base de datos relacional**

PostgreSQL permite representar las relaciones entre empresas, usuarios, productos y pedidos, manteniendo la integridad de los datos mediante restricciones y relaciones.

**Autenticación administrada**

Amazon Cognito permite delegar la gestión de identidades y autenticación en un servicio especializado, reduciendo la necesidad de implementar estos mecanismos desde cero.

**Infraestructura como código**

Terraform permite declarar, versionar y aprovisionar los recursos de infraestructura, facilitando la reproducibilidad y el mantenimiento del entorno.

**Separación de responsabilidades**

El frontend, la lógica de negocio, la persistencia y los servicios de infraestructura se encuentran desacoplados, facilitando su evolución y mantenimiento.

## Aspectos técnicos destacados

- Implementación de endpoints HTTP integrados con funciones AWS Lambda.
- Integración entre servicios AWS y una base de datos PostgreSQL externa.
- Automatización de generación documental y envío de correos.
- Registro de eventos de correo para mejorar la trazabilidad de las comunicaciones.
- Uso de Terraform para administrar infraestructura cloud.
- Optimización del rendimiento del frontend mediante carga diferida de páginas y dependencias.

### Optimización del frontend

Se implementó división de código mediante `React.lazy` y `Suspense` para cargar las páginas bajo demanda.

Como resultado, el bundle JavaScript inicial pasó de aproximadamente **966 KB a 287 KB**, reduciendo su tamaño en torno al **70 %**.

También se incorporó importación dinámica de dependencias utilizadas en operaciones específicas, como la generación de documentos PDF.

## Tecnologías y conceptos aplicados

- Arquitectura cloud y serverless.
- Desarrollo de aplicaciones web full-stack.
- Diseño e integración de APIs REST/HTTP.
- Modelado y consultas en bases de datos relacionales.
- Autenticación y gestión de usuarios.
- Automatización de procesos comerciales.
- Infraestructura como código.
- Optimización de rendimiento frontend.
- Monitoreo y trazabilidad